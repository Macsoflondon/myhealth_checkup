import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * One record owns accreditation: public.provider_accreditations, read
 * through useProviderAccreditations(). Nothing typed into the code may say
 * that a provider, a laboratory or a test holds UKAS, ISO 15189 or a CQC
 * registration.
 *
 * Until 31/12/2026 four typed tables and about sixty sentences did. The card
 * read PROVIDER_META ("ukas: true"), the tables read three flags stored on
 * every test, PROVIDER_DETAILS and the compare transformer each held another
 * list, the test page printed a sentence per provider, and page copy said
 * "every listed provider uses UKAS-accredited UK laboratories". They
 * disagreed with each other and with the record for six of nine providers.
 */
const ROOT = process.cwd();

/** Naming a scheme. */
const SCHEME = /\bUKAS\b|\bCQC\b|ISO[ -]?15189/;
/**
 * Calling something accredited, regulated, registered or certified: the form
 * a claim takes. "UKAS accredits laboratories" explains a scheme and is not
 * one. Neither is the noun, as in "compare providers on accreditation".
 */
const CLAIM =
  /(?:UKAS|CQC|ISO[ -]?15189)[- ]?(?:accredited|regulated|registered|certified|approved)|\baccredited\b|\bregulated (?:UK )?(?:clinic|provider|laborator|facilit)|\bISO certified\b/i;
/**
 * "Accredited", "certified" and "regulated" in the other eleven languages of
 * src/locales (es, fr, de, it, pt, nl, pl, ar, zh, ja). The scheme names are
 * the same in all of them.
 */
const CLAIM_ELSEWHERE =
  /akkreditiert|zertifiziert|accrédité|agréée?s?\b|certifiée?s?\b|réglementée?s?\b|acreditad|certificad[oa]|regulad[oa]|accreditat[oiae]\b|certificat[oiae]\b|regolamentat|geaccrediteerd|gecertificeerd|gereguleerd|akredytowan|certyfikowan|معتمد|مرخص|认证|认可|認証|認定/i;
/** The three flags stored on a test. No page reads them. */
const STORED_FLAG = /lab_ukas_accredited|lab_cqc_regulated|lab_iso15189/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) &&
      !/\.(test|spec)\./.test(entry.name) &&
      !entry.name.endsWith(".d.ts")
      ? [relative(ROOT, path).replaceAll("\\", "/")]
      : [];
  });
}

interface Found {
  file: string;
  line: number;
  text: string;
}

/** Every piece of text a file can show: string literals, templates and JSX. */
export function shownText(file: string, source: string): Found[] {
  const src = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: Found[] = [];
  const add = (node: ts.Node, text: string) => {
    if (text.trim())
      found.push({
        file,
        line: src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1,
        text: text.replace(/\s+/g, " ").trim(),
      });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      add(node, node.text);
    else if (ts.isTemplateExpression(node)) {
      add(node, node.head.text);
      for (const span of node.templateSpans) add(span, span.literal.text);
    } else if (ts.isJsxText(node)) add(node, node.text);
    ts.forEachChild(node, visit);
  };
  visit(src);
  return found;
}

/** The names of the properties a file declares or assigns. */
function propertyNames(file: string, source: string): Found[] {
  const src = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const found: Found[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isPropertyAssignment(node) ||
        ts.isPropertySignature(node) ||
        ts.isShorthandPropertyAssignment(node)) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
    )
      found.push({
        file,
        line: src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1,
        text: node.name.text,
      });
    ts.forEachChild(node, visit);
  };
  visit(src);
  return found;
}

// plugins/ holds the build plugins, which can write into a page's HTML. Until
// 31/12/2026 one that nothing loaded, ogMetaPlugin.ts, still held thirteen
// page descriptions such as "UKAS-accredited, CQC-regulated partners".
const files = [
  ...sourceFiles(join(ROOT, "src")),
  ...sourceFiles(join(ROOT, "plugins")),
].filter(
  (file) =>
    file !== "src/integrations/supabase/types.ts" &&
    file !== "src/routeTree.gen.ts",
);
const text = files.flatMap((file) =>
  shownText(file, readFileSync(join(ROOT, file), "utf8")),
);
const where = (found: Found[]) =>
  found.map(({ file, line, text: words }) => `${file}:${line} ${words}`);

/**
 * Files that hold what a page says about a provider or a group of tests, or
 * that build a page's title and description. None may name a scheme at all.
 */
const NEVER =
  /^plugins\/|^src\/(?:constants\/|config\/|routes\/|lib\/seo\/|data\/compare\/|data\/providerBranding\.ts$|services\/transformers\/|services\/queryBuilders\/|services\/CompareService\.ts$|components\/sections\/hero-|components\/cards\/|components\/compare\/|components\/templates\/|pages\/ProviderProfilePage\.tsx$|pages\/ProviderComparisonPage\.tsx$)/;

/**
 * Files outside that list that may name a scheme, each for a stated reason.
 * None of them may call a provider, a laboratory or a test accredited: only
 * the record's own wording does that.
 */
const NAMES_A_SCHEME: Record<string, string> = {
  "src/lib/provider-accreditation.ts":
    "the record's wording: every badge and detail line is built here",
  "src/components/control/sections/AccreditationRecordSection.tsx":
    "Crux Control shows the record to an admin",
  "src/pages/FAQsPage.tsx":
    "explains what UKAS and the CQC are and when a badge shows",
  "src/pages/AboutUsPage.tsx": "explains when a badge shows",
  "src/pages/HowItWorksPage.tsx": "explains when a badge shows",
  "src/pages/TrustCentrePage.tsx": "says what we record",
  "src/pages/PartnersPage.tsx":
    "names the registers and what we ask a provider for",
  "src/pages/Index.tsx": "says what a badge means",
  "src/pages/AtHomeTestsPage.tsx": "says when a badge shows",
  "src/pages/CompareTests.tsx": "says when a badge shows",
  "src/pages/TestCategoriesPage.tsx": "says when a badge shows",
  "src/pages/GoalDetailPage.tsx": "says when a badge shows",
  "src/pages/SymptomDetailPage.tsx": "says when a badge shows",
  "src/pages/CompareBySymptomPage.tsx": "says when a badge shows",
  "src/pages/CompareByGoalPage.tsx": "says when a badge shows",
  "src/pages/PrivateBloodTestCostGuidePage.tsx":
    "tells a reader what to check and when a badge shows",
  "src/pages/TestosteroneLevelsByAgePage.tsx":
    "tells a reader what to check and when a badge shows",
  "src/data/bloodTestsHubContent.ts":
    "tells a reader what to check and says what we record",
  "src/data/priceGuideContent.ts": "says when a badge shows",
  "src/data/compareCategoryBenefits.ts": "says when a badge shows",
  "src/components/compliance/AffiliateDisclosure.tsx": "says what we record",
  "src/components/compliance/ModernSlaveryStatement.tsx": "says what we record",
  "src/components/compliance/HowWeRank.tsx":
    "says what we record and when a badge shows",
  // The MCP tools describe the listing's three flags to other programs. They
  // are generated into edge functions and belong to the public API work, not
  // to the pages. The rest of src/lib/mcp reads the flags without naming a
  // scheme in words.
  "src/lib/mcp/tools/list-providers.ts": "MCP: describes the listing's flags",
  "src/lib/mcp/tools/get-provider.ts": "MCP: describes the listing's flags",
};
const isMcp = (file: string) => file.startsWith("src/lib/mcp/");

describe("no typed accreditation", () => {
  it("finds the source files and what they show", () => {
    expect(files.length).toBeGreaterThan(500);
    expect(text.length).toBeGreaterThan(5000);
  });

  it("tells a claim from an explanation", () => {
    for (const claim of [
      "Every listed provider uses UKAS-accredited UK laboratories",
      "UKAS accredited labs",
      "CQC regulated",
      "CQC-registered",
      "accredited providers only",
      "ISO 15189-certified facilities",
      "from regulated UK clinics",
      "Randox laboratories (ISO certified)",
    ])
      expect(CLAIM.test(claim), claim).toBe(true);
    for (const explanation of [
      "UKAS accredits medical laboratories against ISO 15189.",
      "Compare UK private test providers on accreditation and price.",
      "registered with the Care Quality Commission",
      "Electrolytes regulated by the kidneys.",
    ])
      expect(CLAIM.test(explanation), explanation).toBe(false);
  });

  it("no constants file, transformer, hero slide, route head, card, table or provider page names a scheme or calls anything accredited", () => {
    const found = text.filter(
      ({ file, text: words }) =>
        NEVER.test(file) &&
        (SCHEME.test(words) || CLAIM.test(words) || STORED_FLAG.test(words)),
    );
    expect(where(found)).toEqual([]);
  });

  it("no constants or data file holds an accreditation field", () => {
    const FIELD =
      /^(?:ukas|cqc|iso15189|accreditations?|labAccreditation|cqcRegistrationNumber|partnerRegulation)$/i;
    const found = files
      .filter((file) => /^src\/(?:constants|data|config)\//.test(file))
      .flatMap((file) =>
        propertyNames(file, readFileSync(join(ROOT, file), "utf8")),
      )
      .filter(({ text: name }) => FIELD.test(name));
    expect(where(found)).toEqual([]);
  });

  it("the typed provider table and the typed page descriptions have not come back", () => {
    expect(existsSync("src/data/compare/detailedProviders.ts")).toBe(false);
    expect(existsSync("plugins/ogMetaPlugin.ts")).toBe(false);
  });

  it("the test page settings name no scheme and no result time", () => {
    const settings = readFileSync(
      "src/constants/providerTestPageConfig.ts",
      "utf8",
    );
    const shown = shownText("providerTestPageConfig.ts", settings)
      .map(({ text: words }) => words)
      .join("\n");
    expect(shown).not.toMatch(/working days|UKAS|CQC|ISO[ -]?15189|accredit/i);
  });

  it("the test page settings hold a name and a logo, and no fact about a provider", () => {
    // Until 31/12/2026 the file typed a badge, features, an "About" list, a
    // results line and a sentence for each provider. They called a stool,
    // urine or swab test a "Blood Test", said "doctors review all results"
    // where the listing records a review on 7 of 95 tests, and named clinics
    // "across the UK" with no source. The page now says what the test's
    // listed row and the accreditation record hold.
    const settings = readFileSync(
      "src/constants/providerTestPageConfig.ts",
      "utf8",
    );
    // A provider's id is the key of its entry.
    const ids = [...settings.matchAll(/\bid: "([a-z-]+)"/g)].map(
      (match) => match[1],
    );
    expect(ids.length).toBeGreaterThanOrEqual(9);
    const allowed = new Set(["id", "name", "logo", ...ids]);
    const typed = propertyNames("providerTestPageConfig.ts", settings)
      .map(({ text: name }) => name)
      .filter((name) => !allowed.has(name));
    expect([...new Set(typed)]).toEqual([]);
    // A name has at most three words. A sentence has more.
    const sentences = shownText("providerTestPageConfig.ts", settings)
      .map(({ text: words }) => words)
      .filter((words) => words.split(" ").length > 3);
    expect(sentences).toEqual([]);
  });

  it("outside those files, a scheme is named only where a listed reason allows it", () => {
    const naming = new Set(
      text
        .filter(({ file }) => !NEVER.test(file))
        .filter(({ text: words }) => SCHEME.test(words))
        .map(({ file }) => file),
    );
    const unlisted = [...naming].filter((file) => !(file in NAMES_A_SCHEME));
    expect(unlisted).toEqual([]);
    // A file that no longer names a scheme leaves the list.
    const stale = Object.keys(NAMES_A_SCHEME).filter(
      (file) => existsSync(join(ROOT, file)) && !naming.has(file),
    );
    expect(stale).toEqual([]);
  });

  it("only the record's own wording calls a laboratory, a provider or a test accredited", () => {
    // One typed sentence stands: the first listing rule on /how-we-rank. It
    // states a condition of listing, not what a named provider holds, and the
    // owner confirmed on 02/01/2027 that every listed provider meets it, some
    // through a laboratory or clinic that another company runs. Every other
    // page points at the rules and types no claim of its own.
    const isListingRule = ({ file, text: words }: Found) =>
      file === "src/components/compliance/HowWeRank.tsx" &&
      words ===
        "Samples processed in a UKAS-accredited ISO 15189 laboratory, or for clinic-based services, a CQC-registered facility.";
    expect(text.filter(isListingRule)).toHaveLength(1);
    const found = text
      .filter(
        ({ file }) =>
          file !== "src/lib/provider-accreditation.ts" && !isMcp(file),
      )
      .filter((shown) => !isListingRule(shown))
      .filter(({ text: words }) => CLAIM.test(words));
    expect(where(found)).toEqual([]);
  });

  it("no data file, function or public file makes the claim", () => {
    const shown = execFileSync(
      "git",
      [
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "src/data",
        "supabase/functions",
        "public",
      ],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter((file) => existsSync(file))
      .filter((file) => !/_vendor|[._]test\.|\/testing\/|\/mcp\//.test(file));
    const found = shown.flatMap((file) => {
      const source = /\.(?:tsx?|json|txt|html|webmanifest)$/.test(file)
        ? readFileSync(file, "utf8")
        : "";
      const texts = /\.tsx?$/.test(file)
        ? shownText(file, source)
        : source
            .split("\n")
            .map((words, index) => ({ file, line: index + 1, text: words }));
      return (
        texts
          .filter(({ text: words }) => CLAIM.test(words))
          // The public API tells a program when it may use the word.
          .filter(({ text: words }) => !/^Only describe a provider/.test(words))
      );
    });
    expect(shown.length).toBeGreaterThan(150);
    expect(where(found)).toEqual([]);
  });

  it("no page reads the three flags stored on a test", () => {
    const found = text
      .filter(({ file }) => !isMcp(file))
      .filter(({ text: words }) => STORED_FLAG.test(words));
    expect(where(found)).toEqual([]);
  });

  it("knows the claim in the other languages of the site", () => {
    for (const claim of [
      "laboratorios acreditados",
      "laboratoires accrédités",
      "akkreditierte Labore",
      "laboratori accreditati",
      "laboratórios acreditados",
      "geaccrediteerde laboratoria",
      "akredytowane laboratoria",
      "مختبرات معتمدة",
      "认证实验室",
      "認定ラボ",
    ])
      expect(CLAIM_ELSEWHERE.test(claim), claim).toBe(true);
  });

  it("no translation file makes the claim either", () => {
    const found = readdirSync("src/locales")
      .filter((name) => name.endsWith(".json"))
      .flatMap((name) => {
        const values: string[] = [];
        // A key counts too: "ukasAccredited" held "200+ available tests".
        const walk = (value: unknown): void => {
          if (typeof value === "string") values.push(value);
          else if (value && typeof value === "object")
            for (const [key, inner] of Object.entries(value)) {
              if (/ukas|cqc|accredit/i.test(key))
                values.push(`UKAS key ${key}`);
              walk(inner);
            }
        };
        walk(JSON.parse(readFileSync(join("src/locales", name), "utf8")));
        return values
          .filter(
            (value) =>
              SCHEME.test(value) ||
              CLAIM.test(value) ||
              CLAIM_ELSEWHERE.test(value),
          )
          .map((value) => `${name}: ${value}`);
      });
    expect(found).toEqual([]);
  });
});
