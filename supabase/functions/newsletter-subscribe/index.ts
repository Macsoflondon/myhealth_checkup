// Newsletter sign-up with a confirmation from the mailbox (double opt-in).
//
// Three requests, all POST with a JSON body:
//   { email, consent: true }           a sign-up. The address is stored as
//                                       pending and sent a confirmation link.
//   { action: "confirm", token }       the link in that email. Only now is
//                                       the address a subscriber.
//   { action: "unsubscribe", token }   the unsubscribe link in every email.
//
// A sign-up does the same and answers the same whether the address is new,
// pending, unsubscribed or already active, so nobody can use the form to
// find out who is subscribed, and nobody but the mailbox owner can subscribe
// an address or undo its opt-out. The rules themselves are in the database
// (migration 20261231131000).
//
// The answer says "check your inbox" only when the email service accepted
// the email. While the sending domain is not verified in Resend it is
// refused, the form says so, and nobody is subscribed. A link from an earlier
// sign-up then works on: the new one never arrived, so it must not end it.
import { clientIp as trustedClientIp } from "../_shared/client-ip.ts";
import {
  BRAND_SENDER_NAME,
  sendEmail,
  SUPPORT_ADDRESS,
} from "../_shared/email.ts";
import { isEmailAddress } from "../_shared/email-address.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  hmacHex,
  ipRateKey,
  outboundEmailAllowed,
  rateLimitHit,
} from "../_shared/rate-limit.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SITE_URL = "https://myhealthcheckup.co.uk";
/** True for a NUL or any other control character. */
const hasControlCharacter = (value: string): boolean => {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
};
const CONFIRM_TOKEN_RE = /^[0-9a-f]{64}$/;
const UNSUBSCRIBE_TOKEN_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** How long a confirmation link works. */
const CONFIRM_DAYS = 7;
const HOUR_SECONDS = 3600;
const SIGN_UPS_PER_ADDRESS = 5; // sign-ups from one address in an hour
const SIGN_UPS_PER_MAILBOX = 3; // sign-ups naming one mailbox in an hour, whoever asks
const LINK_USES_PER_ADDRESS = 20; // confirm or unsubscribe presses from one address in an hour
// One shared budget for confirmation emails, whoever asks: the address is caller-supplied.
const EMAIL_HOURLY_CAP = 60;

const CHECK_INBOX =
  "Check your inbox. We have sent a link to confirm your subscription.";
const EMAIL_NOT_SENT =
  "We could not send the confirmation email. Please try again later.";
const CANNOT_SEND_NOW =
  "We cannot send confirmation emails at the moment. Please try again later.";
const FAILED = "Subscription failed. Please try again.";
const ENTERED_TODAY =
  "This address has been entered several times today. Please check your inbox, or try again tomorrow.";

type Supabase = SupabaseClient;

/** What newsletter_request_confirmation answers: no row over the daily limit. */
interface StoredSignUp {
  unsubscribe: string;
  /** The link this sign-up replaced, by its hash, and when it ends. */
  replaced_hash: string | null;
  replaced_end: string | null;
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

const sha256Hex = async (value: string): Promise<string> =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

const newToken = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

/**
 * Counts one hit. False when the limit is passed. A counter that cannot be
 * read lets the request through: the shared email budget still holds, and it
 * fails closed.
 */
async function within(
  supabase: Supabase,
  endpoint: string,
  key: string,
  limit: number,
): Promise<boolean> {
  try {
    return await rateLimitHit(supabase, endpoint, key, limit, HOUR_SECONDS);
  } catch {
    console.error("newsletter-subscribe: a rate limit could not be read");
    return true;
  }
}

/** The confirmation email. The same words whatever the address's status. */
function confirmationEmail(token: string, unsubscribeToken: string) {
  // The tokens ride in the part of the address after "#", which a browser
  // never sends to a server: they reach no access log, cache or referrer.
  const confirm = `${SITE_URL}/newsletter/confirm#token=${token}`;
  const unsubscribe = `${SITE_URL}/newsletter/unsubscribe#token=${unsubscribeToken}`;
  return {
    subject: "Confirm your subscription to YourHealth Checkup",
    text: [
      "Hello,",
      "We had a request to send this address emails from YourHealth Checkup about new tests and providers. Follow this link to confirm:",
      confirm,
      `The link works once, for ${CONFIRM_DAYS} days.`,
      "If you did not ask for this, you need do nothing. To stop all emails from us, follow this link:",
      unsubscribe,
      "YOURHEALTH CHECKUP LTD (Company No. 16589056)",
    ].join("\n\n"),
    html: `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;color:#333;font-size:16px;line-height:1.6;">
  <div style="background:#081129;padding:32px 24px;text-align:center;border-radius:8px 8px 0 0;">
    <h1 style="color:#ffffff;margin:0;font-size:24px;">Confirm your subscription</h1>
  </div>
  <div style="background:#ffffff;padding:32px 24px;border-radius:0 0 8px 8px;">
    <p style="margin:0 0 16px;">We had a request to send this address emails from YourHealth Checkup about new tests and providers.</p>
    <p style="margin:0 0 24px;"><a href="${confirm}" style="display:inline-block;background:#22c0d4;color:#081129;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px;">Confirm subscription</a></p>
    <p style="margin:0 0 16px;">The link works once, for ${CONFIRM_DAYS} days.</p>
    <p style="margin:0;color:#666;font-size:13px;">If you did not ask for this, you need do nothing. To stop all emails from us, <a href="${unsubscribe}" style="color:#666;">unsubscribe here</a>.</p>
    <p style="margin:24px 0 0;color:#666;font-size:13px;">YOURHEALTH CHECKUP LTD (Company No. 16589056)</p>
  </div>
</div>`,
  };
}

async function signUp(
  req: Request,
  supabase: Supabase,
  serviceKey: string,
  body: Record<string, unknown>,
): Promise<Response> {
  // Honeypot: a field no person sees. Nothing is stored or sent, and the
  // answer says so.
  if (typeof body.hp === "string" && body.hp.length > 0)
    return json(
      {
        error:
          "We could not accept this form. Please email support@myhealthcheckup.co.uk.",
      },
      400,
    );

  const email = (typeof body.email === "string" ? body.email : "")
    .trim()
    .toLowerCase();
  // Where the form sits. A value the database could not store is not kept.
  const source =
    typeof body.source === "string" && !hasControlCharacter(body.source)
      ? body.source.slice(0, 64).toWellFormed()
      : "footer";
  if (!isEmailAddress(email))
    return json({ error: "Please enter a valid email address." }, 400);
  if (body.consent !== true)
    return json({ error: "Consent is required to subscribe." }, 400);

  // Five sign-ups an hour from one address, and three an hour naming one
  // mailbox whoever asks, so the form cannot be used to fill someone's
  // inbox. Both keys are keyed hashes: no address of either kind is stored.
  // Neither depends on the mailbox's status. The database adds five a day
  // for one mailbox.
  if (
    !(await within(
      supabase,
      "newsletter-subscribe",
      await ipRateKey(req.headers, serviceKey),
      SIGN_UPS_PER_ADDRESS,
    ))
  )
    return json({ error: "Too many requests. Please try again later." }, 429);
  if (
    !(await within(
      supabase,
      "newsletter-subscribe-recipient",
      await hmacHex(serviceKey, `newsletter:${email}`),
      SIGN_UPS_PER_MAILBOX,
    ))
  )
    return json(
      {
        error:
          "This address has been entered several times in the last hour. Please check your inbox, or try again later.",
      },
      429,
    );

  // No email can go: say so before anything is stored.
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) {
    console.error("newsletter-subscribe: RESEND_API_KEY is not set");
    return json({ error: CANNOT_SEND_NOW }, 503);
  }
  if (
    !(await outboundEmailAllowed(
      supabase,
      "newsletter-subscribe",
      EMAIL_HOURLY_CAP,
    ))
  ) {
    console.warn("newsletter-subscribe: hourly email cap reached");
    return json({ error: CANNOT_SEND_NOW }, 503);
  }

  // The token exists only in the email. The database holds its hash.
  const token = newToken();
  const tokenHash = await sha256Hex(token);
  const { data, error } = await supabase.rpc(
    "newsletter_request_confirmation",
    {
      p_email: email,
      p_source: source,
      p_token_hash: tokenHash,
      p_expires_at: new Date(
        Date.now() + CONFIRM_DAYS * 24 * HOUR_SECONDS * 1000,
      ).toISOString(),
    },
  );
  const signUpRow = (Array.isArray(data) ? data[0] : undefined) as
    StoredSignUp | undefined;
  if (
    error ||
    !Array.isArray(data) ||
    (signUpRow && typeof signUpRow.unsubscribe !== "string")
  ) {
    console.error("newsletter-subscribe: the sign-up could not be stored");
    return json({ error: FAILED }, 500);
  }
  // The database refuses the sixth sign-up naming one mailbox in 24 hours,
  // whatever its status, and changes nothing. No email goes.
  if (!signUpRow) return json({ error: ENTERED_TODAY }, 429);

  const result = await sendEmail(
    {
      to: [email],
      replyTo: SUPPORT_ADDRESS,
      ...confirmationEmail(token, signUpRow.unsubscribe),
    },
    { apiKey: resendKey, from: SUPPORT_ADDRESS, fromName: BRAND_SENDER_NAME },
  );
  if (result.outcome !== "sent") {
    // Nobody holds the new link, so the one it replaced works again. Asked
    // after every refused email, whether or not a link was replaced, so the
    // time taken does not say which.
    const { error: restoreError } = await supabase.rpc(
      "newsletter_restore_confirmation",
      {
        p_token_hash: tokenHash,
        p_replaced_hash: signUpRow.replaced_hash,
        p_replaced_end: signUpRow.replaced_end,
      },
    );
    if (restoreError)
      console.error(
        "newsletter-subscribe: the earlier link could not be put back",
      );
    console.error(
      `newsletter-subscribe: the confirmation email was not sent (${result.outcome}, HTTP ${result.status ?? "none"})`,
    );
    return json({ error: EMAIL_NOT_SENT }, 502);
  }
  return json({ ok: true, message: CHECK_INBOX });
}

async function useLink(
  req: Request,
  supabase: Supabase,
  serviceKey: string,
  action: "confirm" | "unsubscribe",
  body: Record<string, unknown>,
): Promise<Response> {
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const shape = action === "confirm" ? CONFIRM_TOKEN_RE : UNSUBSCRIBE_TOKEN_RE;
  if (!shape.test(token))
    return json(
      { error: "This link is not complete. Open the link in our email again." },
      400,
    );
  if (
    !(await within(
      supabase,
      `newsletter-${action}`,
      await ipRateKey(req.headers, serviceKey),
      LINK_USES_PER_ADDRESS,
    ))
  )
    return json({ error: "Too many requests. Please try again later." }, 429);

  if (action === "confirm") {
    const { data, error } = await supabase.rpc("newsletter_confirm", {
      p_token_hash: await sha256Hex(token),
      // Kept with the subscription as the record of where consent came from.
      p_consent_ip: trustedClientIp(req.headers),
      p_consent_user_agent: req.headers.get("user-agent"),
    });
    if (error) {
      console.error("newsletter-subscribe: the confirmation failed");
      return json({ error: FAILED }, 500);
    }
    if (data !== true)
      return json(
        {
          error:
            "This link has expired or has already been used. Only the newest link works.",
        },
        410,
      );
    return json({ ok: true, message: "You are subscribed." });
  }

  const { data, error } = await supabase.rpc("newsletter_unsubscribe", {
    p_token: token,
  });
  if (error) {
    console.error("newsletter-subscribe: the unsubscribe request failed");
    return json(
      {
        error:
          "We could not unsubscribe you. Please try again or email support@myhealthcheckup.co.uk.",
      },
      500,
    );
  }
  if (data !== true)
    return json(
      {
        error:
          "We could not find this subscription. Please email support@myhealthcheckup.co.uk and we will remove you.",
      },
      404,
    );
  return json({ ok: true, message: "You are unsubscribed." });
}

// Each call leaves one row in the call log (outcome, status, time taken:
// no address, no words), so a form that fails shows in Crux Control.
Deno.serve(
  withInvocationLog(
    "newsletter-subscribe",
    async (req: Request): Promise<Response> => {
      if (req.method === "OPTIONS")
        return new Response(null, { headers: corsHeaders });
      if (req.method !== "POST")
        return json({ error: "Method not allowed" }, 405);

      const parsed = await readJsonBody(req);
      if (!parsed.ok) return invalidJsonResponse(corsHeaders);
      const body =
        parsed.value !== null && typeof parsed.value === "object"
          ? (parsed.value as Record<string, unknown>)
          : {};

      try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (!supabaseUrl || !serviceKey) {
          console.error("newsletter-subscribe: the database is not set up");
          return json({ error: FAILED }, 503);
        }
        const supabase = createClient(supabaseUrl, serviceKey);
        const action = body.action;
        if (action === "confirm" || action === "unsubscribe")
          return await useLink(req, supabase, serviceKey, action, body);
        if (action !== undefined && action !== "subscribe")
          return json({ error: "Unknown action." }, 400);
        return await signUp(req, supabase, serviceKey, body);
      } catch {
        // What failed may carry the address: it is not logged.
        console.error("newsletter-subscribe: the request failed");
        return json({ error: FAILED }, 500);
      }
    },
    "visitors",
  ),
);
