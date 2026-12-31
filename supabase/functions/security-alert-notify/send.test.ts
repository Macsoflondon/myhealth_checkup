import { assertEquals } from "jsr:@std/assert@1.0.19";
import { RESEND_TEST_SENDER, sendAlertEmail } from "./send.ts";

const FROM = "support@example.test";
const NOT_VERIFIED = {
  statusCode: 403,
  message:
    "The example.test domain is not verified. Please, add and verify your domain",
};

interface Sent {
  from: string;
  to: string[];
}

/** A fake Resend. Each call answers with the next reply; the last one repeats. */
function resend(replies: Array<(mail: Sent) => Response | Promise<Response>>) {
  const mails: Sent[] = [];
  const waits: number[] = [];
  const fetchFn = ((_url: string, init: RequestInit) => {
    const mail = JSON.parse(String(init.body)) as Sent;
    mails.push(mail);
    const reply = replies[Math.min(mails.length, replies.length) - 1]!;
    return Promise.resolve(reply(mail));
  }) as unknown as typeof fetch;
  const send = (to: string[]) =>
    sendAlertEmail(
      { to, subject: "s", html: "<p>h</p>" },
      {
        apiKey: "key-for-tests",
        from: FROM,
        fetchFn,
        wait: (ms) => (waits.push(ms), Promise.resolve()),
      },
    );
  return { mails, waits, send };
}
const ok = () => Response.json({ id: "mail" });
const answer = (status: number, body: unknown) => () =>
  Response.json(body, { status });

Deno.test(
  "each recipient gets their own email from the verified sender",
  async () => {
    const fake = resend([ok]);
    const result = await fake.send(["a@example.test", "b@example.test"]);
    assertEquals(result, {
      outcome: "sent",
      accepted: 2,
      sender: FROM,
      status: 200,
      error: null,
    });
    assertEquals(
      fake.mails.map((mail) => mail.to),
      [["a@example.test"], ["b@example.test"]],
    );
  },
);

Deno.test(
  "an unverified domain falls back to Resend's own sender and says so",
  async () => {
    const fake = resend([answer(403, NOT_VERIFIED), ok]);
    const result = await fake.send(["owner@example.test"]);
    assertEquals([result.outcome, result.sender], ["sent", RESEND_TEST_SENDER]);
    assertEquals(
      fake.mails.map((mail) => mail.from),
      [
        `YourHealth Checkup alerts <${FROM}>`,
        `YourHealth Checkup alerts <${RESEND_TEST_SENDER}>`,
      ],
    );
  },
);

Deno.test(
  "a refusal is reported as refused, without any address in the reason",
  async () => {
    const fake = resend([
      answer(403, NOT_VERIFIED),
      answer(403, {
        message:
          "You can only send testing emails to your own email address (jane.doe@example.com).",
      }),
    ]);
    const result = await fake.send(["someone@example.test"]);
    assertEquals(
      [result.outcome, result.accepted, result.status],
      ["refused", 0, 403],
    );
    assertEquals(
      result.error,
      "1 of 1 not accepted: HTTP 403 You can only send testing emails to your own email address ([email]).",
    );
    assertEquals(fake.waits, [], "a refusal is not retried");
  },
);

Deno.test("one refused address does not cost the other its alert", async () => {
  const fake = resend([
    answer(403, NOT_VERIFIED),
    ok,
    answer(403, { message: "not your address" }),
  ]);
  const result = await fake.send(["owner@example.test", "other@example.test"]);
  assertEquals([result.outcome, result.accepted], ["sent", 1]);
  assertEquals(result.error, "1 of 2 not accepted: HTTP 403 not your address");
});

Deno.test(
  "a busy or broken provider is tried once more, then reported as failed",
  async () => {
    const recovered = resend([answer(503, { message: "try later" }), ok]);
    assertEquals((await recovered.send(["a@example.test"])).outcome, "sent");
    assertEquals(recovered.waits.length, 1);

    const down = resend([answer(500, { message: "down" })]);
    const result = await down.send(["a@example.test"]);
    assertEquals(
      [result.outcome, result.status, down.mails.length],
      ["failed", 500, 2],
    );

    const lost = resend([
      () => Promise.reject(new TypeError("connection reset")),
    ]);
    const noAnswer = await lost.send(["a@example.test"]);
    assertEquals([noAnswer.outcome, noAnswer.status], ["failed", null]);
    assertEquals(
      noAnswer.error,
      "1 of 1 not accepted: no answer (TypeError: connection reset)",
    );
  },
);
