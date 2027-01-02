import { clientIp as trustedClientIp } from "../_shared/client-ip.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  ipRateKey,
  outboundEmailAllowed,
  rateLimitHit,
} from "../_shared/rate-limit.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { COMPANY_LINE } from "../_shared/company.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface SubscribeBody {
  email?: string;
  source?: string;
  consent?: boolean;
  hp?: string;
}

const RATE_LIMIT_MAX = 5; // max signups per IP
const RATE_LIMIT_WINDOW_MIN = 60; // minutes
// One shared budget for welcome emails, whoever asks: the address is caller-supplied.
const EMAIL_HOURLY_CAP = 60;

// Each call leaves one row in the call log (outcome, status, time taken:
// no address, no words), so a form that fails shows in Crux Control.
Deno.serve(
  withInvocationLog(
    "newsletter-subscribe",
    async (req: Request): Promise<Response> => {
      if (req.method === "OPTIONS") {
        return new Response(null, { headers: corsHeaders });
      }

      if (req.method !== "POST") {
        return json({ error: "Method not allowed" }, 405);
      }

      try {
        const body = (await req.json().catch(() => ({}))) as SubscribeBody;

        // Honeypot — bots fill hidden fields. Pretend success and bail.
        if (body.hp && body.hp.length > 0) {
          return json({ ok: true, message: "Thanks — you're subscribed." });
        }

        // A number or null where text belongs used to throw and answer 500.
        const email = (typeof body.email === "string" ? body.email : "")
          .trim()
          .toLowerCase();
        const source = (
          typeof body.source === "string" ? body.source : "footer"
        ).slice(0, 64);
        const consent = body.consent === true;

        if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
          return json({ error: "Please enter a valid email address." }, 400);
        }
        if (!consent) {
          return json({ error: "Consent is required to subscribe." }, 400);
        }

        const supabase = createClient(
          Deno.env.get("SUPABASE_URL") ?? "",
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
        );

        // Kept with the sign-up as evidence of consent. Null when the address
        // is not known: the column is an inet and cannot hold a word, so a
        // local or preview request used to answer 500 here.
        const ip = trustedClientIp(req.headers);
        const ua = req.headers.get("user-agent") ?? null;

        // At most five an hour from one address. The key is a keyed hash of
        // the address: until 30/12/2026 the address itself was written to
        // api_rate_limits, against the rule in _shared/rate-limit.ts.
        let allowed = true;
        try {
          allowed = await rateLimitHit(
            supabase,
            "newsletter-subscribe",
            await ipRateKey(
              req.headers,
              Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
            ),
            RATE_LIMIT_MAX,
            RATE_LIMIT_WINDOW_MIN * 60,
          );
        } catch {
          console.error(
            "newsletter-subscribe: the rate limit could not be read",
          );
        }
        if (!allowed) {
          return json(
            { error: "Too many requests. Please try again later." },
            429,
          );
        }

        // Write only: the email's unique constraint handles duplicates without reading
        // private subscriber records or changing an existing opt-out. Duplicate and
        // new addresses receive the same response; duplicates get no welcome email.
        const { error: insErr } = await supabase
          .from("newsletter_subscribers")
          .insert({
            email,
            source,
            status: "active",
            consent_ip: ip,
            consent_user_agent: ua,
          });
        if (insErr?.code === "23505") {
          return json({ ok: true, message: "Thanks — you're subscribed." });
        }
        if (insErr) throw insErr;

        // Best-effort welcome email (non-blocking failure)
        const resendKey = Deno.env.get("RESEND_API_KEY");
        const emailAllowed =
          Boolean(resendKey) &&
          (await outboundEmailAllowed(
            supabase,
            "newsletter-subscribe",
            EMAIL_HOURLY_CAP,
          ));
        if (resendKey && !emailAllowed) {
          console.warn(
            "newsletter-subscribe: hourly email cap reached, signup stored, welcome email skipped",
          );
        }
        if (resendKey && emailAllowed) {
          try {
            const resend = new Resend(resendKey);
            await resend.emails.send({
              from: "YourHealth Checkup <support@myhealthcheckup.co.uk>",
              reply_to: "support@myhealthcheckup.co.uk",
              to: [email],
              subject: "Welcome to YourHealth Checkup",
              html: `
            <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;">
              <div style="background:#081129;padding:32px 24px;text-align:center;border-radius:8px 8px 0 0;">
                <h1 style="color:#ffffff;margin:0;font-size:24px;">You're subscribed</h1>
              </div>
              <div style="background:#ffffff;padding:32px 24px;border-radius:0 0 8px 8px;">
                <p style="color:#333;font-size:16px;line-height:1.6;margin:0 0 16px;">
                  Thanks for joining YourHealth Checkup. You'll receive independent updates on private health testing, new providers, and price changes — no spam.
                </p>
                <p style="color:#666;font-size:13px;line-height:1.6;margin:24px 0 0;">
                  You can unsubscribe at any time by replying to any of our emails.
                </p>
                <p style="color:#666;font-size:12px;line-height:1.6;margin:16px 0 0;">${COMPANY_LINE}</p>
              </div>
            </div>
          `,
            });
          } catch (mailErr) {
            console.warn("Welcome email failed:", mailErr);
          }
        }

        return json({ ok: true, message: "Thanks — you're subscribed." });
      } catch (err) {
        console.error("newsletter-subscribe error:", err);
        return json({ error: "Subscription failed. Please try again." }, 500);
      }
    },
  ),
);

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}
