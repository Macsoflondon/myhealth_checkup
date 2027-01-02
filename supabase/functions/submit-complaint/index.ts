// Takes a complaint or feedback from /complaints.
//
// The complaint is stored first, in public.consumer_complaints. Only then are
// the two emails sent: one to our support mailbox, one to the person with
// their reference. Each stamp on the row (notified_at, acknowledged_at) is
// set only when the email service accepted that email. So a refused email
// loses nothing: the complaint is in Crux Control, and the health check
// reports one that reached neither the mailbox nor an admin.
//
// The answer is true in every case: a reference only when the row was
// stored, and "acknowledged" only when the acknowledgement was accepted.
//
// The name, address and message are personal data, and the message can hold
// health details. They go to the table and the support mailbox and nowhere
// else: never to a log line.
import {
  BRAND_SENDER_NAME,
  sendEmail,
  SUPPORT_ADDRESS,
} from "../_shared/email.ts";
import { isEmailAddress } from "../_shared/email-address.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import {
  ipRateKey,
  outboundEmailAllowed,
  rateLimitHit,
} from "../_shared/rate-limit.ts";
import { invalidJsonResponse, readJsonBody } from "../_shared/request-body.ts";
import { COMPANY_LINE } from "../_shared/company.ts";
import {
  DATA_COMPLAINT_LIMIT,
  DATA_REQUEST_LIMIT,
  REPLY_TIME,
} from "../_shared/reply-time.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const RATE_LIMIT_MAX = 5; // max submissions per IP
const RATE_LIMIT_WINDOW_MIN = 60; // minutes
// One shared budget for acknowledgements, whoever asks: the address is caller-supplied.
const ACK_HOURLY_CAP = 30;
// One shared budget for the emails to our own mailbox, whoever asks, so a
// flood of forms cannot fill it or use up the email service's allowance. A
// complaint over the budget is still stored: Crux Control lists it and the
// health check reports it.
const NOTIFY_HOURLY_CAP = 30;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MESSAGE_MAX = 5000;

/** Shown when nothing reached us, with another way to get it to us. */
const NOT_RECEIVED =
  "We could not send your message, so we have not received it. Please email support@myhealthcheckup.co.uk.";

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

/**
 * Text from the form, safe to store: a value that is not text is empty, and a
 * broken character or a NUL cannot reach the database.
 */
const clean = (value: unknown): string =>
  typeof value === "string"
    ? value.toWellFormed().replaceAll("\u0000", "").trim()
    : "";

/** Its length as the table's own checks count it: characters, not code units. */
const size = (value: string): number => [...value].length;

/** A short field: one line, cut at the table's limit for it. */
const line = (value: unknown, max: number): string =>
  [...clean(value).replace(/\s+/g, " ")].slice(0, max).join("");

const newReference = (): string => {
  const random = crypto.getRandomValues(new Uint32Array(1))[0]!;
  return `MHC-${Date.now().toString(36).toUpperCase()}-${random
    .toString(36)
    .toUpperCase()
    .padStart(4, "0")
    .slice(-4)}`;
};

// Each call leaves one row in the call log (outcome, status, time taken:
// no address, no words), so a form that fails shows in Crux Control.
Deno.serve(
  withInvocationLog(
    "submit-complaint",
    async (req: Request) => {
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
        // Honeypot: a field no person sees. Nothing is stored, and the answer
        // says so, in case a browser filled it in for a real person.
        if (typeof body.hp === "string" && body.hp.length > 0)
          return json(
            {
              error:
                "We could not accept this form. Please email support@myhealthcheckup.co.uk.",
            },
            400,
          );

        const name = line(body.name, 120);
        // The address and the message are never cut: a cut address is someone
        // else's, and a cut message is not what the person sent.
        const email =
          typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const category = line(body.category, 40).toLowerCase();
        const providerName = line(body.providerName, 160);
        const orderRef = line(body.orderRef, 64);
        const message = clean(body.message);
        const consent = body.consent === true;

        if (!name) return json({ error: "Please enter your name." }, 400);
        if (!isEmailAddress(email))
          return json({ error: "Please enter a valid email address." }, 400);
        if (!ALLOWED_CATEGORIES.has(category))
          return json({ error: "Please choose a valid category." }, 400);
        if (size(message) < 20)
          return json(
            {
              error:
                "Please provide at least 20 characters describing the issue.",
            },
            400,
          );
        if (size(message) > MESSAGE_MAX)
          return json(
            { error: "Please keep your message to 5,000 characters or fewer." },
            400,
          );
        if (!consent)
          return json(
            {
              error: "You must consent to us processing your data to respond.",
            },
            400,
          );

        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (!supabaseUrl || !serviceKey) {
          console.error("[submit-complaint] the database is not set up");
          return json({ error: NOT_RECEIVED }, 503);
        }
        const supabase = createClient(supabaseUrl, serviceKey);

        // At most five an hour from one address. The key is a keyed hash of
        // the address, never the address. A counter that cannot be read lets
        // the complaint through: a person must always be able to complain.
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
        if (!allowed)
          return json(
            {
              error:
                "You have sent several messages in the last hour. Please try again later or email support@myhealthcheckup.co.uk.",
            },
            429,
          );

        // Store first. Until this row exists nothing has been received.
        let reference = "";
        let stored = false;
        for (let attempt = 0; attempt < 2 && !stored; attempt++) {
          reference = newReference();
          const { error } = await supabase.from("consumer_complaints").insert({
            reference,
            category,
            name,
            email,
            provider_name: providerName || null,
            order_ref: orderRef || null,
            message,
            consent_given_at: new Date().toISOString(),
          });
          if (!error) stored = true;
          // 23505: the reference is taken. Anything else will not mend itself.
          else if (error.code !== "23505") break;
        }
        if (!stored) {
          console.error("[submit-complaint] the complaint could not be stored");
          return json({ error: NOT_RECEIVED }, 500);
        }

        // The complaint exists from here on, so the person gets the reference
        // whatever becomes of the emails.
        let acknowledged = false;
        try {
          const apiKey = Deno.env.get("RESEND_API_KEY");
          if (!apiKey) {
            console.error(
              `[submit-complaint] ${reference} stored, RESEND_API_KEY is not set, no email sent`,
            );
            return json({ ok: true, reference, acknowledged });
          }
          const sender = {
            apiKey,
            from: SUPPORT_ADDRESS,
            fromName: BRAND_SENDER_NAME,
          };
          const stamp = async (column: "notified_at" | "acknowledged_at") => {
            const { error } = await supabase
              .from("consumer_complaints")
              .update({ [column]: new Date().toISOString() })
              .eq("reference", reference);
            if (error)
              console.error(
                `[submit-complaint] ${reference}: ${column} could not be stamped`,
              );
          };

          // The acknowledgement to the person, within the shared hourly budget.
          if (
            await outboundEmailAllowed(
              supabase,
              "submit-complaint",
              ACK_HOURLY_CAP,
            )
          ) {
            const result = await sendEmail(
              {
                to: [email],
                replyTo: SUPPORT_ADDRESS,
                subject: `We have your message (reference ${reference})`,
                text: [
                  "Hello,",
                  `We have your message. Your reference is ${reference}.`,
                  `We reply to every submission ${REPLY_TIME}.`,
                  `If you have made a data protection request, by law we must answer it ${DATA_REQUEST_LIMIT}. If you have complained about how we use your personal data, by law we must acknowledge it ${DATA_COMPLAINT_LIMIT}. This email is that acknowledgement.`,
                  "If you are unhappy with our answer, you can contact the Citizens Advice consumer service on 0808 223 1133, which passes cases to Trading Standards. You can also contact the Advertising Standards Authority (ASA) about our advertising, or the Information Commission's Office (ICO) about your personal data.",
                  "To add anything, reply to this email and quote your reference.",
                  `Compliance team, ${COMPANY_LINE}`,
                ].join("\n\n"),
                html: `
        <p>Hello,</p>
        <p>We have your message. Your reference is <strong>${reference}</strong>.</p>
        <p>We reply to every submission <strong>${REPLY_TIME}</strong>.</p>
        <p>If you have made a data protection request, by law we must answer it
           <strong>${DATA_REQUEST_LIMIT}</strong>. If you have complained
           about how we use your personal data, by law we must acknowledge it
           ${DATA_COMPLAINT_LIMIT}. This email is that acknowledgement.</p>
        <p>If you are unhappy with our answer, you can contact the Citizens
           Advice consumer service on 0808 223 1133, which passes cases to
           Trading Standards. You can also contact the Advertising Standards
           Authority (ASA) about our advertising, or the Information
           Commission's Office (ICO) about your personal data.</p>
        <p>To add anything, reply to this email and quote your reference.</p>
        <p>Compliance team, ${COMPANY_LINE}</p>
      `,
              },
              sender,
            );
            acknowledged = result.outcome === "sent";
            if (acknowledged) await stamp("acknowledged_at");
            else
              console.warn(
                `[submit-complaint] ${reference} stored, the acknowledgement was not sent (${result.outcome})`,
              );
          } else {
            console.warn(
              `[submit-complaint] ${reference} stored, hourly acknowledgement cap reached`,
            );
          }

          // The email to our own mailbox, within its own shared hourly
          // budget. It says whether the person has their acknowledgement, so
          // someone can send one by hand.
          if (
            !(await outboundEmailAllowed(
              supabase,
              "submit-complaint-notify",
              NOTIFY_HOURLY_CAP,
            ))
          ) {
            console.warn(
              `[submit-complaint] ${reference} stored, hourly cap on emails to the support mailbox reached`,
            );
            return json({ ok: true, reference, acknowledged });
          }
          const notice = {
            to: [SUPPORT_ADDRESS],
            subject: `[${reference}] ${category.toUpperCase()} from ${name}`,
            html: `
      <h2>New ${esc(category)} submission</h2>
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
        ${
          acknowledged
            ? "The person was emailed their reference."
            : "The person was NOT emailed an acknowledgement. Acknowledge by hand."
        }
        Reply ${REPLY_TIME}. By law, answer a data protection request
        ${DATA_REQUEST_LIMIT}. Acknowledge a data protection complaint
        ${DATA_COMPLAINT_LIMIT}. The complaint is also in Crux Control,
        Complaints.
      </p>
    `,
          };
          let result = await sendEmail({ ...notice, replyTo: email }, sender);
          // An address the email service will not take as a reply address must
          // not cost the mailbox its copy: the address is in the email itself.
          if (
            result.outcome === "refused" &&
            (result.status === 400 || result.status === 422)
          )
            result = await sendEmail(notice, sender);
          if (result.outcome === "sent") await stamp("notified_at");
          else
            console.error(
              `[submit-complaint] ${reference} stored, the email to the support mailbox was not sent (${result.outcome})`,
            );
        } catch {
          // What failed may carry what the person typed: it is not logged.
          console.error(
            `[submit-complaint] ${reference} stored, an email failed`,
          );
        }
        return json({ ok: true, reference, acknowledged });
      } catch {
        // The error itself may carry what the person typed: it is not logged.
        console.error("[submit-complaint] the request failed");
        return json({ error: NOT_RECEIVED }, 500);
      }
    },
    "visitors",
  ),
);
