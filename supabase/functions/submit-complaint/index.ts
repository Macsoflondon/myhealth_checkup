import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  ipRateKey,
  outboundEmailAllowed,
  rateLimitHit,
} from "../_shared/rate-limit.ts";
import { COMPANY_LINE } from "../_shared/company.ts";
import {
  DATA_COMPLAINT_LIMIT,
  DATA_REQUEST_LIMIT,
  REPLY_TIME,
} from "../_shared/reply-time.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { Resend } from "https://esm.sh/resend@2.0.0";

const RATE_LIMIT_MAX = 5; // max submissions per IP
const RATE_LIMIT_WINDOW_MIN = 60; // minutes
// One shared budget for acknowledgements, whoever asks: the address is caller-supplied.
const ACK_HOURLY_CAP = 30;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Shown when nothing reached us, with another way to get it to us. */
const NOT_RECEIVED =
  "We could not send your message, so we have not received it. Please email support@myhealthcheckup.co.uk.";

interface ComplaintBody {
  name?: string;
  email?: string;
  category?: string;
  providerName?: string;
  orderRef?: string;
  message?: string;
  consent?: boolean;
  hp?: string; // honeypot
}

const ALLOWED_CATEGORIES = new Set([
  "complaint",
  "feedback",
  "data_protection",
  "ranking_dispute",
  "accessibility",
  "other",
]);

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

// Each call leaves one row in the call log (outcome, status, time taken:
// no address, no words), so a form that fails shows in Crux Control.
Deno.serve(
  withInvocationLog("submit-complaint", async (req: Request) => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: corsHeaders });
    if (req.method !== "POST")
      return json({ error: "Method not allowed" }, 405);

    try {
      const body = (await req.json().catch(() => ({}))) as ComplaintBody;

      // Honeypot
      if (body.hp && body.hp.length > 0) {
        return json({ ok: true, reference: "MHC-IGNORED" });
      }

      const name = (body.name ?? "").trim().slice(0, 120);
      const email = (body.email ?? "").trim().toLowerCase().slice(0, 254);
      const category = (body.category ?? "").trim().toLowerCase();
      const providerName = (body.providerName ?? "").trim().slice(0, 160);
      const orderRef = (body.orderRef ?? "").trim().slice(0, 64);
      const message = (body.message ?? "").trim().slice(0, 5000);
      const consent = body.consent === true;

      if (!name) return json({ error: "Please enter your name." }, 400);
      if (!email || !EMAIL_RE.test(email))
        return json({ error: "Please enter a valid email address." }, 400);
      if (!ALLOWED_CATEGORIES.has(category))
        return json({ error: "Please choose a valid category." }, 400);
      if (message.length < 20)
        return json(
          {
            error:
              "Please provide at least 20 characters describing the issue.",
          },
          400,
        );
      if (!consent)
        return json(
          { error: "You must consent to us processing your data to respond." },
          400,
        );

      // At most five an hour from one address. The key is a keyed hash of
      // the address: until 30/12/2026 the address itself was written to
      // api_rate_limits, against the rule in _shared/rate-limit.ts. A counter
      // that cannot be read lets the complaint through: a person must
      // always be able to complain.
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (supabaseUrl && serviceKey) {
        const supabase = createClient(supabaseUrl, serviceKey);
        let allowed = true;
        try {
          allowed = await rateLimitHit(
            supabase,
            "submit-complaint",
            await ipRateKey(req.headers, serviceKey),
            RATE_LIMIT_MAX,
            RATE_LIMIT_WINDOW_MIN * 60,
          );
        } catch {
          console.error("[submit-complaint] the rate limit could not be read");
        }
        if (!allowed) {
          return json(
            { error: "Too many requests. Please try again later." },
            429,
          );
        }
      }

      const reference = `MHC-${Date.now().toString(36).toUpperCase()}-${Math.random()

        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      const apiKey = Deno.env.get("RESEND_API_KEY");
      if (!apiKey) {
        console.error("[submit-complaint] RESEND_API_KEY missing");
        return json({ error: NOT_RECEIVED }, 503);
      }
      const resend = new Resend(apiKey);

      const html = `
      <h2>New consumer ${esc(category)} submission</h2>
      <p><strong>Reference:</strong> ${reference}</p>
      <p><strong>Received:</strong> ${new Date().toISOString()}</p>
      <hr/>
      <p><strong>Name:</strong> ${esc(name)}</p>
      <p><strong>Email:</strong> ${esc(email)}</p>
      <p><strong>Category:</strong> ${esc(category)}</p>
      ${providerName ? `<p><strong>Provider:</strong> ${esc(providerName)}</p>` : ""}
      ${orderRef ? `<p><strong>Order ref:</strong> ${esc(orderRef)}</p>` : ""}
      <hr/>
      <p style="white-space:pre-wrap">${esc(message)}</p>
      <hr/>
      <p style="font-size:12px;color:#666">
        Reply ${REPLY_TIME}. By law, answer a data protection request
        ${DATA_REQUEST_LIMIT}. Acknowledge a data protection complaint ${DATA_COMPLAINT_LIMIT}. The consumer was told about Citizens Advice, the ASA and the ICO.
      </p>
    `;

      // Internal notification to compliance inbox. This email is the only
      // record of the submission, and Resend answers a refusal as a value, it
      // does not throw: a refused send must never read as "received".
      const { error: notifyError } = await resend.emails.send({
        from: "YourHealth Checkup <support@myhealthcheckup.co.uk>",
        to: ["support@myhealthcheckup.co.uk"],
        reply_to: email,
        subject: `[${reference}] ${category.toUpperCase()} from ${name}`,
        html,
      });
      if (notifyError) {
        console.error(
          `[submit-complaint] the email to the compliance inbox was refused: ${notifyError.name ?? "error"}`,
        );
        return json({ error: NOT_RECEIVED }, 502);
      }

      // Consumer acknowledgement, within the shared hourly budget. The complaint
      // itself has already reached the compliance inbox above.
      const ackAllowed =
        supabaseUrl && serviceKey
          ? await outboundEmailAllowed(
              createClient(supabaseUrl, serviceKey),
              "submit-complaint",
              ACK_HOURLY_CAP,
            )
          : false;
      if (!ackAllowed) {
        console.warn(
          `[submit-complaint] hourly acknowledgement cap reached, ${reference} delivered to compliance, acknowledgement skipped`,
        );
        return json({ ok: true, reference });
      }
      const { error: ackError } = await resend.emails.send({
        from: "YourHealth Checkup <support@myhealthcheckup.co.uk>",
        to: [email],
        subject: `We've received your submission (ref ${reference})`,
        html: `
        <p>Hello,</p>
        <p>Thank you for contacting YourHealth Checkup. Your reference is
           <strong>${reference}</strong>.</p>
        <p>We reply to every submission <strong>${REPLY_TIME}</strong>.</p>
        <p>If you have made a data protection request, by law we must answer it
           <strong>${DATA_REQUEST_LIMIT}</strong>. If you have complained
           about how we use your personal data, by law we must acknowledge it
           ${DATA_COMPLAINT_LIMIT}. This email is that acknowledgement.</p>
        <p>If you are unhappy with our answer, you can contact the Citizens
           Advice consumer service on 0808 223 1133, which passes cases to
           Trading Standards. You can also contact the Advertising Standards
           Authority (ASA) about our advertising, or the Information
           Commissioner's Office (ICO) about your personal data.</p>
        <p>Compliance team, ${COMPANY_LINE}</p>
      `,
      });
      // The submission itself has reached the compliance inbox. Only the
      // courtesy copy to the sender failed, and the page shows the reference.
      if (ackError)
        console.warn(
          `[submit-complaint] ${reference} delivered to compliance, the acknowledgement was refused: ${ackError.name ?? "error"}`,
        );

      return json({ ok: true, reference });
    } catch (err) {
      console.error("[submit-complaint] error", err);
      return json({ error: NOT_RECEIVED }, 500);
    }
  }),
);
