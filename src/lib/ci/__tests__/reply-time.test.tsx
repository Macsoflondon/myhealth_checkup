// Every reply from us has one time, the owner's commitment of 02/01/2027.
// Until then pages and emails promised 24 hours, 1, 2, 3, 5, 10, 15 and 20
// business days for the same message.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DATA_REQUEST_LIMIT,
  REPLY_TIME,
  withReplyTimeLine,
} from "../../../../supabase/functions/_shared/reply-time";
import { deliverContactMessage } from "@/lib/contact/contact.server";
import { ASSISTANT_INSTRUCTIONS } from "@/lib/assistant/assistant-prompt";
import FairTradingPolicy from "@/components/compliance/FairTradingPolicy";
import HowWeRank from "@/components/compliance/HowWeRank";
import PrivacyPolicy from "@/components/compliance/PrivacyPolicy";
import AboutUsPage from "@/pages/AboutUsPage";
import AccessibilityPage from "@/pages/AccessibilityPage";
import ComplaintsPage from "@/pages/ComplaintsPage";
import ContactPage from "@/pages/ContactPage";

const nothing = vi.hoisted(() => () => null);
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<object>()),
  useServerFn: () => vi.fn(),
}));
vi.mock("@/lib/contact/contact.functions", () => ({
  submitContactMessage: vi.fn(),
}));
vi.mock("react-helmet-async", () => ({ Helmet: nothing }));
vi.mock("@/components/layout/Header", () => ({ default: nothing }));
vi.mock("@/components/layout/Footer", () => ({ default: nothing }));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: nothing }));

const ROOT = process.cwd();
const SOURCE = "supabase/functions/_shared/reply-time.ts";
/** The guide for AI readers. A route serves it: src/routes/llms[.]txt.ts. */
const LLMS = "src/discovery/llms.txt";

const NUMBER =
  "(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|fifteen|twenty|thirty)";
const DURATION = `${NUMBER}(?:\\s*(?:-|–|to|or)\\s*${NUMBER})?[\\s-]+(?:(?:business|working|calendar)[\\s-]+)?(?:hour|day|week|month)s?\\b`;
/** Words for something we do with a message we received. */
const REPLY =
  "\\b(?:repl(?:y|ies)\\b|respon[ds]\\w*|acknowledg\\w*|investigat\\w*|get back to you|be in touch|(?:written )?outcome|initial assessment|remediation|matters resolved|service level)";
/** A reply word and a length of time in one statement, in either order. */
const TYPED_TIME = new RegExp(
  `${REPLY}[^.;?!]{0,90}?\\b${DURATION}|\\b(?:within|up to|in)\\s+${DURATION}[^.;?!]{0,40}?${REPLY}`,
  "i",
);

/** What a file says, without comments, tags or line breaks. */
function words(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/.*$/gm, " ")
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/\{" "\}/g, " ")
    .replace(/\s+/g, " ");
}

function files(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory())
        // Admin screens and the price syncs say nothing to a visitor about us.
        return /^(__tests__|_vendor|node_modules|testing|fixtures|admin|control|scrape|integrations)$/.test(
          entry.name,
        ) || /^(soc|mhc)-/.test(entry.name)
          ? []
          : files(path);
      return /\.(tsx?|json|txt)$/.test(entry.name) &&
        !/[._]test\.|\.gen\./.test(entry.name) &&
        path !== SOURCE
        ? [path]
        : [];
    },
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("our reply time", () => {
  it("is the owner's commitment, and the legal limit stays the law's", () => {
    expect(REPLY_TIME).toBe("within 14 working days");
    expect(DATA_REQUEST_LIMIT).toContain("within one month");
  });

  it("recognises every wording that was removed", () => {
    for (const removed of [
      "Response time: Within 24 hours",
      "We respond within two business days.",
      "We aim to respond within 2 business days",
      "we will investigate within five working days",
      "We acknowledge within two business days and respond fully within ten.",
      "Complaints are acknowledged within 10 working days",
      '{ label: "Acknowledgement", time: "Within 1 business day" }',
      '{ label: "Initial assessment", time: "Within 5 business days" }',
      '{ label: "Full written outcome", time: "Within 20 business days" }',
      '{ label: "Remediation plan where required", time: "Within 15 business days" }',
      '{ label: "Complex matters resolved", time: "Within 10 business days" }',
      "Full response Within 10 business days for standard matters.",
    ])
      expect(removed).toMatch(TYPED_TIME);
    // A provider's own times are not ours.
    expect("Results are typically returned in 2–5 working days").not.toMatch(
      TYPED_TIME,
    );
  });

  it("is typed in no page, email, prompt or public file", () => {
    const found = [
      ...files("src"),
      ...files("supabase/functions"),
      ...files("plugins"),
    ].flatMap((path) => {
      const text = words(readFileSync(join(ROOT, path), "utf8"));
      // llms.txt holds the shared time as text. The test below keeps it the
      // same as the constant, and the /llms.txt route writes it in again.
      const match = (
        path === LLMS ? text.replaceAll(REPLY_TIME, "") : text
      ).match(TYPED_TIME);
      return match ? [`${path}: ${match[0]}`] : [];
    });
    expect(found).toEqual([]);
  });

  it("is what llms.txt says", () => {
    const llms = readFileSync(join(ROOT, LLMS), "utf8");
    expect(llms).toBe(withReplyTimeLine(llms));
    expect(llms).toContain(`We reply ${REPLY_TIME}.`);
    // The route writes the line in again, so a file left behind by a new
    // commitment still answers with the right one.
    const stale = llms.replace(REPLY_TIME, "within 2 business days");
    expect(stale).not.toBe(llms);
    expect(withReplyTimeLine(stale)).toBe(llms);
    expect(
      readFileSync(join(ROOT, "src/routes/llms[.]txt.ts"), "utf8"),
    ).toContain("withReplyTimeLine(withCommissionLine(file))");
  });

  it("is the only reply time on each page that promises one", () => {
    for (const Page of [
      ContactPage,
      ComplaintsPage,
      AccessibilityPage,
      HowWeRank,
      FairTradingPolicy,
    ]) {
      const { container, unmount } = render(<Page />);
      const text = container.textContent ?? "";
      unmount();
      expect(text).toContain(REPLY_TIME);
      expect(text.replaceAll(REPLY_TIME, "")).not.toMatch(
        /\b(?:business|working|calendar) (?:day|hour)|within 24 hours/i,
      );
    }
  });

  it("keeps the legal limit wherever a data protection request can be made", () => {
    for (const Page of [PrivacyPolicy, ComplaintsPage, ContactPage]) {
      const { container, unmount } = render(<Page />);
      expect(container.textContent).toContain(DATA_REQUEST_LIMIT);
      unmount();
    }
  });

  it("is what the assistant is told", () => {
    expect(ASSISTANT_INSTRUCTIONS).toContain(REPLY_TIME);
    expect(ASSISTANT_INSTRUCTIONS).toContain(DATA_REQUEST_LIMIT);
  });

  it("is what the contact form's confirmation email says", async () => {
    const send = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ id: "mail" }),
    );
    vi.stubGlobal("fetch", send);
    await deliverContactMessage(
      "key-for-tests",
      {
        firstName: "A",
        lastName: "Visitor",
        email: "visitor@example.test",
        phone: "",
        subject: "A question",
        message: "A question about a listing.",
        hp: "",
      },
      "REF-1",
      true,
    );
    expect(send).toHaveBeenCalledTimes(2);
    expect(String(send.mock.calls[1]![1].body)).toContain(
      `We reply ${REPLY_TIME}.`,
    );
  });
});

describe("the About page", () => {
  it("carries none of the out-of-date launch and funding claims, nor does any other file", () => {
    // Removed by the owner on 02/01/2027.
    const claim =
      /grant funding|onboarded \w+ trusted|public launch targeted|late-stage platform|launched in 2025/i;
    const { container } = render(<AboutUsPage />);
    expect(container.textContent).not.toMatch(claim);
    expect(
      [...files("src"), ...files("plugins")].filter((path) =>
        claim.test(words(readFileSync(join(ROOT, path), "utf8"))),
      ),
    ).toEqual([]);
  });
});
