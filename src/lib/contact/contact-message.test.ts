import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ limits: [] as string[] }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    inputValidator: () => ({ handler: (run: unknown) => run }),
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: vi.fn() }));
vi.mock("@/lib/server/shared-rate-limit", () => ({
  sharedRateLimit: () => Promise.resolve(world.limits.shift() ?? "allowed"),
}));

import { handleContactMessage } from "./contact-handler.server";
import { readContactInput } from "./contact.functions";
import { deliverContactMessage } from "./contact.server";
import {
  CONTACT_LIMITED,
  CONTACT_NOT_SENT,
  CONTACT_REFUSED,
  SUPPORT_INBOX,
  type ContactInput,
} from "./contact.shared";

const message: ContactInput = {
  firstName: "Alex",
  lastName: "Example",
  email: "alex@example.test",
  subject: "A question\r\nBcc: other@example.test",
  message: "Is <b>this</b> test sold as a home kit?",
};
type Sent = { to: string[]; subject: string; html: string; reply_to?: string };

/** An email service that gives these answers in turn, then accepts. */
function service(...answers: [number, string][]) {
  const sent: Sent[] = [];
  const signals: unknown[] = [];
  const fetchFn = (async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)) as Sent);
    signals.push(init?.signal);
    const [status, text] = answers.shift() ?? [200, "{}"];
    return new Response(text, { status });
  }) as typeof fetch;
  return { sent, signals, fetchFn, wait: async () => {} };
}

beforeEach(() => {
  world.limits = [];
  vi.stubEnv("RESEND_API_KEY", "key-for-tests");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("deliverContactMessage", () => {
  it("sends the message, then an acknowledgement with none of the visitor's words", async () => {
    const mail = service();
    expect(
      await deliverContactMessage("key", message, "MHC-1", true, mail),
    ).toEqual({ delivered: true, acknowledged: true });
    const [support, reply] = mail.sent;
    expect(support).toMatchObject({
      to: [SUPPORT_INBOX],
      reply_to: "alex@example.test",
      subject: "[MHC-1] Contact form: A question Bcc: other@example.test",
    });
    expect(support?.html).toContain("Is &lt;b&gt;this&lt;/b&gt; test");
    expect(reply?.to).toEqual(["alex@example.test"]);
    expect(JSON.stringify(reply)).not.toMatch(/Alex|home kit|A question/);
    expect(mail.signals.every((s) => s instanceof AbortSignal)).toBe(true);
  });

  it("says a refused message was not delivered, and sends no acknowledgement", async () => {
    const no: [number, string] = [
      403,
      '{"message":"You can only send to owner@example.test"}',
    ];
    const mail = service(no);
    expect(
      await deliverContactMessage("key", message, "MHC-1", true, mail),
    ).toEqual({ delivered: false, acknowledged: false });
    expect(mail.sent).toHaveLength(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(
      /@example\.test/,
    );
  });

  it("tries once more after a fault, and without a reply address the service refused", async () => {
    const busy = service([503, ""]);
    expect(
      (await deliverContactMessage("key", message, "R", false, busy)).delivered,
    ).toBe(true);
    const picky = service([422, '{"message":"Invalid reply_to"}']);
    expect(
      (await deliverContactMessage("key", message, "R", false, picky))
        .delivered,
    ).toBe(true);
    expect(picky.sent[1]?.reply_to).toBeUndefined();
  });

  it("keeps a delivered message delivered when only the acknowledgement fails", async () => {
    const mail = service([200, "{}"], [403, "{}"]);
    expect(
      await deliverContactMessage("key", message, "R", true, mail),
    ).toEqual({ delivered: true, acknowledged: false });
  });
});

describe("the contact form", () => {
  const request = new Request("https://site.test/contact");

  it("gives a reference only when the message was accepted", async () => {
    const mail = service();
    vi.stubGlobal("fetch", mail.fetchFn);
    const receipt = await handleContactMessage(message, request);
    expect(receipt).toMatchObject({ ok: true, acknowledged: true });
    expect(mail.sent[0]?.subject).toContain(receipt.reference);
    vi.stubGlobal("fetch", service([403, "{}"]).fetchFn);
    await expect(handleContactMessage(message, request)).rejects.toThrow(
      CONTACT_NOT_SENT,
    );
  });

  it("tells the visitor where to write when it cannot send or they are over the limit", async () => {
    const mail = service();
    vi.stubGlobal("fetch", mail.fetchFn);
    world.limits = ["limited"];
    await expect(handleContactMessage(message, request)).rejects.toThrow(
      CONTACT_LIMITED,
    );
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(handleContactMessage(message, request)).rejects.toThrow(
      CONTACT_NOT_SENT,
    );
    expect(mail.sent).toHaveLength(0);
    for (const sentence of [CONTACT_LIMITED, CONTACT_NOT_SENT, CONTACT_REFUSED])
      expect(sentence).toMatch(/^[^.]+support@myhealthcheckup\.co\.uk[^.]*\.$/);
  });

  it("sends support at most thirty messages an hour, whoever writes", async () => {
    const mail = service();
    vi.stubGlobal("fetch", mail.fetchFn);
    // This visitor is within their own limit, all visitors together are not.
    world.limits = ["allowed", "limited"];
    await expect(handleContactMessage(message, request)).rejects.toThrow(
      CONTACT_NOT_SENT,
    );
    expect(mail.sent).toHaveLength(0);
    // Counters that cannot be read never cost a visitor their message.
    world.limits = ["unavailable", "unavailable"];
    const receipt = await handleContactMessage(message, request);
    expect(receipt).toMatchObject({ ok: true, acknowledged: false });
    expect(mail.sent).toHaveLength(1);
  });

  it("refuses a filled hidden field and a bad form in one plain sentence", () => {
    expect(readContactInput({ ...message, hp: "" }).email).toBe(message.email);
    for (const bad of [
      { ...message, hp: "https://spam.example" },
      { ...message, message: "short" },
      { ...message, email: "no" },
      null,
    ])
      expect(() => readContactInput(bad)).toThrow(new Error(CONTACT_REFUSED));
  });
});
