import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  BRAND_SENDER_NAME,
  RESEND_TEST_SENDER,
  sendEmail,
  SUPPORT_ADDRESS,
  whyNotSent,
} from "./email.ts";

const NOT_VERIFIED = {
  statusCode: 403,
  message:
    "The myhealthcheckup.co.uk domain is not verified. Please, add and verify your domain",
};
const OWNER_ONLY = {
  statusCode: 403,
  message:
    "You can only send testing emails to your own email address (owner@example.com).",
};

type Mail = Record<string, unknown>;

/** A fake Resend. Each call answers with the next reply; the last one repeats. */
function resend(replies: Array<() => Response | Promise<Response>>) {
  const mails: Mail[] = [];
  const fetchFn = ((_url: string, init: RequestInit) => {
    mails.push(JSON.parse(String(init.body)) as Mail);
    return Promise.resolve(
      replies[Math.min(mails.length, replies.length) - 1]!(),
    );
  }) as unknown as typeof fetch;
  const send = (email: Parameters<typeof sendEmail>[0]) =>
    sendEmail(email, {
      apiKey: "key-for-tests",
      from: SUPPORT_ADDRESS,
      fromName: BRAND_SENDER_NAME,
      fetchFn,
      wait: () => Promise.resolve(),
    });
  return { mails, send };
}
const ok = () => Response.json({ id: "mail" });
const answer = (status: number, body: unknown) => () =>
  Response.json(body, { status });

Deno.test(
  "an email leaves from the brand address with its text, html and reply address",
  async () => {
    const fake = resend([ok]);
    const result = await fake.send({
      to: ["reader@example.test"],
      subject: "Hello",
      text: "plain words",
      html: "<p>words</p>",
      replyTo: "consumer@example.test",
    });
    assertEquals(result, {
      outcome: "sent",
      accepted: 1,
      sender: SUPPORT_ADDRESS,
      status: 200,
      error: null,
    });
    assertEquals(fake.mails, [
      {
        from: "YourHealth Checkup <support@myhealthcheckup.co.uk>",
        to: ["reader@example.test"],
        subject: "Hello",
        html: "<p>words</p>",
        text: "plain words",
        reply_to: "consumer@example.test",
      },
    ]);
  },
);

Deno.test("a part that was not given is not sent as an empty one", async () => {
  const fake = resend([ok]);
  await fake.send({ to: ["a@example.test"], subject: "s", text: "t" });
  assertEquals(Object.keys(fake.mails[0]!).sort(), [
    "from",
    "subject",
    "text",
    "to",
  ]);
});

Deno.test(
  "the real domain is tried first, and the test address only after 'not verified'",
  async () => {
    // The day the domain is verified the first request is accepted.
    const verified = resend([ok]);
    const sent = await verified.send({
      to: ["reader@example.test"],
      subject: "s",
      text: "t",
    });
    assertEquals([sent.outcome, sent.sender], ["sent", SUPPORT_ADDRESS]);
    assertEquals(verified.mails.length, 1);

    // Another 403 is a refusal, not a reason to change the sender.
    const blocked = resend([
      answer(403, { message: "This API key is restricted" }),
    ]);
    const refused = await blocked.send({
      to: ["reader@example.test"],
      subject: "s",
      text: "t",
    });
    assertEquals(
      [refused.outcome, refused.sender, blocked.mails.length],
      ["refused", SUPPORT_ADDRESS, 1],
    );
  },
);

Deno.test("why an email did not go, in words an admin can act on", async () => {
  const cases: Array<[Array<() => Response | Promise<Response>>, string]> = [
    [
      [answer(403, NOT_VERIFIED), answer(403, OWNER_ONLY)],
      "the sending domain is not verified in Resend, which then accepts email only for the address that owns the Resend account",
    ],
    [
      [answer(422, { message: "Invalid `to` field" })],
      "the email service refused it (HTTP 422)",
    ],
    [
      [answer(429, { message: "Too many requests" })],
      "the email service is over its sending limit (HTTP 429)",
    ],
    [
      [answer(503, { message: "down" })],
      "the email service has a fault (HTTP 503)",
    ],
    [
      [() => Promise.reject(new TypeError("connection reset"))],
      "the email service did not answer",
    ],
  ];
  for (const [replies, sentence] of cases) {
    const result = await resend(replies).send({
      to: ["reader@example.test"],
      subject: "s",
      text: "t",
    });
    assertEquals(whyNotSent(result), sentence);
    assertEquals(
      `${result.error} ${whyNotSent(result)}`.includes("example."),
      false,
      "no address in the reason",
    );
  }
  // The unverified domain reached the owner through the test address.
  const owner = await resend([answer(403, NOT_VERIFIED), ok]).send({
    to: ["owner@example.com"],
    subject: "s",
    text: "t",
  });
  assertEquals([owner.outcome, owner.sender], ["sent", RESEND_TEST_SENDER]);
});
