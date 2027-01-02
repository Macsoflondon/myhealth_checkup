import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPLY_TIME } from "../../../../supabase/functions/_shared/reply-time";

/**
 * No page, locale file or email types a time beside the word complaint, in any
 * of the site's languages. Every reply of ours has one time, REPLY_TIME in
 * supabase/functions/_shared/reply-time.ts: the owner's commitment of
 * 02/01/2027. reply-time.test.tsx holds the English wordings to it. This test
 * reads for a length of time near the word complaint itself, so a translated
 * sentence, or one split across a tag or a line, is seen too.
 *
 * /complaints, /fair-trading, "How we rank" and the contact page each typed
 * their own times, and three of the four disagreed. From 31/12/2026 to
 * 02/01/2027 this branch held three complaint times of its own (2 business
 * days, 10 business days, 30 calendar days) in complaint-times.ts.
 */
const SOURCE = "supabase/functions/_shared/reply-time.ts";
/** The guide for AI readers holds the time as text: reply-time.test.tsx. */
const LLMS = "src/discovery/llms.txt";
const DURATION =
  /\b(?:\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen|fifteen|twenty|twenty-eight|thirty|sixty|ninety)[\s-]+(?:(?:business|working|calendar)[\s-]+)?(?:hours?|days?|weeks?|months?)\b/gi;
const COMPLAINT =
  /complain|\bSLA\b|reclama[cç]|réclamation|beschwerde|klacht|skarg|reklamacj|reclamo|شكو|投诉|投訴|苦情/i;
/** Text this near the word complaint is read as speaking of it. */
const NEAR = 200;

/**
 * A stated time that is not one: how long we keep a message, and opening
 * hours. Only the time itself is let through, not another one near it.
 */
const NOT_A_COMPLAINT_TIME = /^(?:24 months|24 hours(?= a day))/;

/**
 * How often we read prices, which the legal page says in the paragraph that
 * links to the complaints page.
 */
const OTHER_TIMES = new Set(["src/pages/LegalPage.tsx: 6 hours"]);

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" || entry.name === "_vendor"
        ? []
        : files(path);
    return /\.(tsx?|json|txt)$/.test(entry.name) &&
      !/\.test\.|\.gen\.|types\.ts$/.test(entry.name)
      ? [path]
      : [];
  });

export const typedComplaintTimes = (text: string): string[] => {
  // Comments speak of old wordings on purpose. Tags and quotes are no text.
  const shown = text
    .replace(/\/\*[\s\S]*?\*\/|(?<![:"'])\/\/.*$/gm, " ")
    .replace(/<\/?[a-z][^>]*>|\{" "\}/gi, " ")
    .replace(/\s+/g, " ");
  return [...shown.matchAll(DURATION)].flatMap((found) => {
    const around = shown.slice(
      Math.max(0, found.index - NEAR),
      found.index + NEAR,
    );
    return COMPLAINT.test(around) &&
      !NOT_A_COMPLAINT_TIME.test(shown.slice(found.index))
      ? [found[0]]
      : [];
  });
};

describe("how long a complaint takes", () => {
  it("is the one time the owner committed to", () => {
    expect(REPLY_TIME).toBe("within 14 working days");
  });

  it("is typed nowhere else", () => {
    const found = [...files("src"), ...files("supabase/functions")]
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => file !== SOURCE)
      .flatMap((file) => {
        const text = readFileSync(file, "utf8");
        return typedComplaintTimes(
          file === LLMS ? text.replaceAll(REPLY_TIME, "") : text,
        ).map((time) => `${file}: ${time}`);
      })
      .filter((entry) => !OTHER_TIMES.has(entry));
    expect(found.join("\n")).toBe("");
  });

  it("reaches every page and email that states one", () => {
    for (const file of [
      "src/pages/ComplaintsPage.tsx",
      "src/pages/ContactPage.tsx",
      "src/pages/AccessibilityPage.tsx",
      "src/components/compliance/FairTradingPolicy.tsx",
      "src/components/compliance/HowWeRank.tsx",
      "src/components/compliance/SupportSLA.tsx",
      "src/components/control/sections/ComplaintsSection.tsx",
      "src/lib/contact/contact.server.ts",
      "supabase/functions/submit-complaint/index.ts",
    ])
      expect(readFileSync(file, "utf8"), file).toMatch(/\bREPLY_TIME\b/);
  });

  it("would be seen if typed again, across a line or a tag, in words or figures", () => {
    for (const text of [
      "Complaints are acknowledged\n   within 10 working days and",
      "<p>Complaint</p><p>Within <strong>5 business days</strong></p>",
      "our complaints process. We respond fully within ten days",
      '"complaints": "Beschwerden: 3 days"',
      "Our 10-day complaint answer",
      "a complaint takes eight weeks and we keep it for 24 months",
    ])
      expect(typedComplaintTimes(text), text).not.toEqual([]);
    expect(typedComplaintTimes("Results arrive in 2 working days")).toEqual([]);
  });
});
