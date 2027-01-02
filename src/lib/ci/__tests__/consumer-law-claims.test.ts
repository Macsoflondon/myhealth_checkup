// Nobody has certified the site against consumer or advertising law. Until
// 02/01/2027 seven pages and files said it complied in full with the CMA, the
// DMCC Act or the ASA. A page may say what we aim to follow, in the shared words.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ASSISTANT_INSTRUCTIONS } from "@/lib/assistant/assistant-prompt";
import {
  ADVERTISING_AIM,
  CONSUMER_GUIDANCE_AIM,
} from "@/lib/legal/site-statements";

const RULES =
  "(?:CMA|ASA|DMCC|CPRs|CAP Code|Competition and Markets Authority|Advertising Standards Authority|Digital Markets|Unfair Trading|consumer (?:protection|law)|all (?:\\w+ ){0,2}(?:laws?|regulations|rules))";
const CLAIM =
  "(?:compl(?:y|ies|iant|iance|ying)|certified|approved by|(?:in )?(?:full )?alignment with|aligned with|conforms? to)";
const COMPLIES = new RegExp(
  `\\b${CLAIM}\\b[^.;?!"]{0,90}?\\b${RULES}\\b|\\b${RULES}\\b[^.;?!"]{0,50}?\\b${CLAIM}\\b|\\bcontent follows (?:the )?${RULES}`,
  "i",
);

/** What a file says, without comments, tags or line breaks. */
const words = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*(?:\/\/|#).*$/gm, " ")
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/\{" "\}/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const files = execFileSync(
  "git",
  [
    "ls-files",
    "-co",
    "--exclude-standard",
    "src",
    "plugins",
    "supabase/functions",
    "public/llms.txt",
  ],
  { encoding: "utf8" },
)
  .split("\n")
  .filter(
    (file) =>
      /\.(tsx?|json|txt)$/.test(file) &&
      !/[._]test\.|\.gen\.|_vendor|\/fixtures\/|integrations\/supabase\/types/.test(
        file,
      ),
  );

describe("claims about consumer and advertising law", () => {
  it("recognises every wording that was removed", () => {
    for (const removed of [
      "We comply in full with the Competition and Markets Authority and the Digital Markets, Competition and Consumers Act 2024.",
      "YourHealth Checkup operates in full compliance with the UK Competition and Markets Authority (CMA)",
      "CMA & DMCC compliance",
      "CMA & ASA Compliant",
      "honest comparison and CMA-compliant consumer information",
      "honesty, and fairness in full alignment with the Consumer Protection from Unfair Trading Regulations 2008",
      "3. Compliance with the Consumer Protection from Unfair Trading Regulations 2008 (CPRs)",
      "4. Compliance with the Digital Markets, Competition and Consumers Act 2024",
      "Our marketing complies with Advertising Standards Authority (ASA) and CMA requirements.",
      "to ensure continuous compliance with UK consumer protection and competition law",
      "Aligned with our CMA, DMCC Act 2024, GDPR, and Equality Act obligations",
      "Comparison content follows Competition and Markets Authority and Advertising Standards Authority guidance.",
      "We comply with all UK laws",
    ])
      expect(removed).toMatch(COMPLIES);
    for (const allowed of [CONSUMER_GUIDANCE_AIM, ADVERTISING_AIM])
      expect(allowed).not.toMatch(COMPLIES);
  });

  it("are made in no page, email, prompt or public file", () => {
    expect(files.length).toBeGreaterThan(500);
    const found = files.flatMap((file) => {
      const match = words(readFileSync(file, "utf8")).match(COMPLIES);
      return match ? [`${file}: ${match[0]}`] : [];
    });
    expect(found).toEqual([]);
  });

  it("give the shared words in llms.txt and to the assistant", () => {
    const llms = readFileSync("src/discovery/llms.txt", "utf8");
    expect(llms).toContain(CONSUMER_GUIDANCE_AIM);
    expect(llms).toContain(ADVERTISING_AIM);
    expect(ASSISTANT_INSTRUCTIONS).toContain(CONSUMER_GUIDANCE_AIM);
  });
});
