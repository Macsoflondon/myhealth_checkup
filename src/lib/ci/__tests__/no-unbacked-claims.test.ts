import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Claims the site may not make in its own voice, because no record backs
 * them. Each was live until 30/12/2026.
 */
const ROOT = process.cwd();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : sourceFiles(path);
    // .txt: the discovery file for AI crawlers (src/discovery/llms.txt) is
    // the site's own voice too, and no rule read it until 01/01/2027.
    return /\.(ts|tsx|json|txt)$/.test(entry.name) &&
      !/\.(test|spec)\./.test(entry.name)
      ? [path]
      : [];
  });
}

interface Line {
  file: string;
  line: number;
  text: string;
}
const lines: Line[] = [
  ...sourceFiles(join(ROOT, "src")),
  ...sourceFiles(join(ROOT, "supabase/functions")),
].flatMap((path) => {
  const file = relative(ROOT, path).replaceAll("\\", "/");
  return readFileSync(path, "utf8")
    .split("\n")
    .map((text, index) => ({ file, line: index + 1, text }));
});

/** The words of a line, without what a formatter puts round them. */
const words = (text: string) =>
  text
    .replace(/^\s*(?:\/\/|\*)\s?/, "")
    .replace(/<\/?[a-zA-Z][^>]*>|\{["'`]\s["'`]\}/g, " ")
    .replace(/^\s*\+?\s*["'`]|["'`]\s*\+?\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Every place that makes a claim. A formatter wraps a sentence at 80
 * characters, so a claim is looked for across a line's end as well: until
 * 31/12/2026 "Trusted by" on one line and "thousands" on the next passed.
 */
const joined = lines.map(({ file, text }, index) => {
  const next = lines[index + 1];
  return next?.file === file ? `${words(text)} ${words(next.text)}` : "";
});
const stating = (claim: RegExp): Line[] =>
  lines.flatMap((here, index) => {
    if (claim.test(here.text)) return [here];
    const text = joined[index]!;
    // A claim that stands whole on the next line is found there.
    return claim.test(text) && !claim.test(words(lines[index + 1]!.text))
      ? [{ ...here, text }]
      : [];
  });

/**
 * A provider called trusted, top, leading or vetted, with the words that can
 * stand between ("trusted UK test providers"). No record ranks or vets one.
 */
const RANKED_PROVIDER =
  /\b(?:trusted|top|leading|vetted) (?:(?:UK|British|private|health|medical|blood|test|testing|screening|diagnostic) ){0,4}(?:providers|clinics|laborator(?:y|ies))\b/i;

describe("claims no record backs", () => {
  it("names no security certificate as held by us or by every provider", () => {
    // The FAQ page said "All providers are GDPR-compliant with ISO 27001
    // certified data security" and that all data is "encrypted using
    // industry-standard AES-256", while the Trust Centre says we claim no
    // such certificate. A line may still report what one provider states,
    // or say that we do not hold a certificate.
    const certificate = /ISO[ -]?27001|AES-256|SOC ?2|HIPAA/i;
    const attributed =
      /\bstates?\b|provider-stated|do not claim|not certified/i;
    const found = stating(certificate)
      .filter(({ text }) => !attributed.test(text))
      // The Trust Centre's denial runs over two lines.
      .filter(({ file }) => file !== "src/pages/TrustCentrePage.tsx")
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("claims no customers, sales rank or rating that nothing measures", () => {
    // Until 30/12/2026: "Trusted by thousands", "50,000+ Customers served",
    // "4.8\u2605 Average rating" (passed to fourteen category pages), "Join
    // thousands of customers", a "Best selling" sort that ordered by
    // biomarker count, and a home section headed "most popular tests ... of
    // the week" that showed the first test of each provider by name.
    const claim =
      /trusted by thousands|thousands of (?:customers|people|users|patients)|customers served|average rating|highest[- ]rated tests|best[- ]selling|best selling|join thousands|\d[\d,]*\+ (?:customers|users|people|reviews|tests compared)|\d\.\d ?\u2605|of the week/i;
    const found = stating(claim)
      // The reviews route explains in a comment that the site holds none, and
      // the second file quotes the heading of a provider's own page.
      .filter(
        ({ file }) =>
          file !== "src/routes/reviews.tsx" &&
          file !== "supabase/functions/_shared/scrape/popular-lists.ts",
      )
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("does not say every result is reviewed, or that every laboratory works to one standard", () => {
    // Until 31/12/2026 the FAQ page said "all results are reviewed by
    // qualified healthcare professionals", "The tests use identical
    // laboratory standards and equipment" (as the NHS) and "Home test kits
    // use the same laboratory standards", and the cancer screening page
    // listed "Results reviewed by qualified healthcare professionals". The
    // listing records a clinical review on 22 of 765 tests, and the
    // accreditation record shows a laboratory for four of nine providers.
    // A test page says what its own row records.
    const claim =
      /all results are reviewed|every result is reviewed|results reviewed by qualified|reviewed by qualified healthcare professionals|identical laboratory standards|same laboratory standards|same standards as the NHS/i;
    const found = stating(claim).map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("does not say that most tests or every guide's test come with a clinician's review, or that a laboratory is validated", () => {
    // Until 31/12/2026 two guides promised "a clinician-reviewed report" and
    // a result time for every test, the FAQ said "many include GP review
    // services", and two page descriptions called every listed test
    // "clinically validated" and every laboratory "trusted ... accurate".
    const claim =
      /(?:many|most) (?:\w+ ){0,3}(?:include|offer)s? (?:a )?(?:GP|doctor|clinician|clinical)[- ]review|clinician-reviewed reports?|every clinically validated|ranges are clinically validated|(?:trusted|certified|validated) (?:UK )?lab(?:s|orator)/i;
    const found = stating(claim).map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("calls no provider trusted or top", () => {
    // No record ranks or vets a provider. src/data lost these words on
    // 31/12/2026; ten page descriptions and headings kept them a day longer.
    // On 01/01/2027 the page of providers still carried the word in its
    // title ("Trusted UK test providers"), its structured data, its
    // breadcrumb and the guide for AI readers, past the words this rule knew.
    const found = stating(RANKED_PROVIDER)
      .filter(({ text }) => !/^\s*(?:\/\/|\*|\/\*|\{\/\*)/.test(text))
      // Words the chat may not say.
      .filter(({ file }) => file !== "src/lib/assistant/reply-guard.ts")
      .map(({ file, line, text }) => `${file}:${line} ${text.trim()}`);
    expect(found).toEqual([]);
  });

  it.each([
    ["Compare tests from trusted UK providers", true],
    ["Trusted UK test providers", true],
    ["Trusted UK Health Test Providers", true],
    ["from top UK private blood test providers", true],
    ["the leading private clinics", true],
    ["a vetted laboratory", true],
    ['"trusted-providers": "Providers we compare",', false],
    ["Your trusted platform for comparing private health tests.", false],
    ["Scroll to the top. Providers are listed by price.", false],
  ])("reads %j as ranking a provider: %j", (text, ranked) => {
    expect(RANKED_PROVIDER.test(text)).toBe(ranked);
  });

  it("says nothing about order, popularity or reviews that the site does not do", () => {
    // Until 02/01/2027: "Nearest clinic" and "Accreditation strength" sorts
    // that never existed, "sponsored placements are labelled" with no
    // sponsored place anywhere, "most-booked tests" and "popular searches"
    // that nothing counts, a partner "of the month" that never changed,
    // prices "refreshed daily", and provider pages titled "reviews and tests".
    const claim =
      /nearest clinic|accreditation strength|sponsored placements?|most[- ]booked|popular (?:searches|destinations)\b|of the month|refreshed (?:daily|regularly)|reviews and tests|reviewed and compared|reviews and endorsements|value="relevance"|(?:loading )?live prices (?:are|")|\b(?:top|best|highly)[- ]rated\b/i;
    const files = [
      // "home.popularSearches" in the locale files is not shown anywhere.
      ...lines.filter(({ file }) => !file.startsWith("src/locales/")),
      // The guide for AI readers is src/discovery/llms.txt, read above.
      ...["public/manifest.json"].flatMap((file) =>
        readFileSync(join(ROOT, file), "utf8")
          .split("\n")
          .map((text, index) => ({ file, line: index + 1, text })),
      ),
    ];
    const found = files
      .filter(({ text }) => claim.test(text))
      .filter(({ text }) => !/^\s*(?:\/\/|\*|\/\*)/.test(text))
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("dates no page with today's date", () => {
    // The terms said "Last updated" and then the day of the visit.
    const found = lines
      .filter(({ file }) => /^src\/(pages|components)\//.test(file))
      .filter(({ text }) => /new Date\(\)\.toLocaleDateString/.test(text))
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("does not call prices real-time or live", () => {
    // Prices are read from each provider every six hours. Two FAQ answers
    // and the web manifest said "real-time" until 30/12/2026.
    const claim =
      /real[- ]?time (?:pric|rate|cost)|pric\w* (?:are |is )?(?:updated |shown |displayed )?(?:in )?real[- ]?time|live price feed|always see current/i;
    const found = stating(claim).map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
    expect(readFileSync("public/manifest.json", "utf8")).not.toMatch(
      /real[- ]?time/i,
    );
  });

  /**
   * Until 01/01/2027 "How it works" promised results "within 3-5 days", the
   * FAQ "2-14 days" and the hormones page "2-5 working days". The listing
   * holds same-day tests and one of 35 working days. The FAQ also said that
   * all providers offer a PDF report, that all kits hold a prepaid envelope,
   * that prices include delivery, and that a professional reviews every
   * sample. The listing records none of that.
   */
  const TYPED_SERVICE = new RegExp(
    [
      "all (?:providers|kits|results) (?:offer|include|come)|pre-?paid (?:royal mail )?(?:return )?(?:envelope|packaging)",
      "replacement kit free|express (?:results|options)|(?:include|include review by) (?:expert|fertility) (?:consultations|specialists)",
      "is reviewed by healthcare professionals|include testing and standard delivery|instant confirmation",
    ].join("|"),
    "i",
  );

  it.each([
    "All providers offer a PDF report",
    "a pre-paid Royal Mail return envelope",
    "All results come with instant confirmation",
  ])("reads %j as a service for everyone", (text) => {
    expect(TYPED_SERVICE.test(text)).toBe(true);
  });

  it("types no service for every provider", () => {
    const found = stating(TYPED_SERVICE)
      .filter(({ file }) =>
        /^src\/(?:pages|routes|data|components|locales|constants)\//.test(file),
      )
      .filter(({ file }) => !/^src\/components\/(?:control|admin)\//.test(file))
      .filter(({ text }) => !/^\s*(?:\/\/|\*|\/\*)/.test(text))
      .map(({ file, line, text }) => `${file}:${line} ${text.trim()}`);
    expect(found).toEqual([]);
  });

  /**
   * The one rule for a typed time: figures or words, hours to weeks, before or
   * after the word "results", on a page, in an email or for AI readers.
   */
  const NUMBER =
    "(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a few|several)";
  const SPAN = `${NUMBER}(?:\\s?(?:-|\u2013|to|or)\\s?${NUMBER})?[\\s-]?(?:working |business |calendar )?(?:hours?|days?|weeks?)\\b`;
  const TYPED_TIME = new RegExp(
    [
      `\\b(?:results?|turnaround|reports?|delivery|delivered|kits? (?:arrives?|comes?))\\b[^.\u00a3]{0,90}\\b${SPAN}(?! (?:before|ago))`,
      `\\b${SPAN} (?:results?|turnaround|delivery)\\b`,
      "\\b(?:same|next)[- ]day (?:results?|turnaround|delivery)",
    ].join("|"),
    "i",
  );

  it("types no result or delivery time, emails and the guide for AI readers included", () => {
    expect(lines.some(({ file }) => file === "src/discovery/llms.txt")).toBe(
      true,
    );
    const found = stating(TYPED_TIME)
      .filter(
        ({ file }) =>
          !/^src\/(?:test|integrations|components\/(?:control|admin))\//.test(
            file,
          ) &&
          !/^src\/pages\/Admin/.test(file) &&
          // The syncs, which read a provider's own words for its time.
          !/^supabase\/functions\/(?:mhc-|_shared\/scrape\/|[\w-]*scrape)/.test(
            file,
          ),
      )
      // A sentence over two lines has lost its comment mark: read the line.
      .filter(({ file, line, text }) => {
        const source = lines.find((l) => l.file === file && l.line === line);
        return !/^\s*(?:\/\/|\*|\/\*|\{\/\*)/.test(source?.text ?? text);
      })
      .map(({ file, line, text }) => `${file}:${line} ${text.trim()}`);
    expect(found).toEqual([]);
  });

  it.each([
    ["Results within 5 days", true],
    ["Your report is ready in two working days", true],
    ["`Turnaround: 48 hours`", true],
    ["2-day results", true],
    ["Results in 2 working days", true],
    ["Most results returned in a few working days", true],
    ["Most hormone test results are available within 2-5 working days.", true],
    ["Results within 24 hours", true],
    ["results within 3-5 days", true],
    ["Results in 3 to 5days", true],
    ["Delivery takes two days", true],
    ["How long do results take? Two days", true],
    ["Next-day results", true],
    ["aria-label={`Kit arrives in a few days`}", true],
    ["Prices are checked every six hours", false],
    ["Your results arrived 2 days ago", false],
    ["Each test's page gives its result time.", false],
    ["Each test's page gives the provider's own result time", false],
    ["Stop biotin two days before the test, or the result can change", false],
  ])("reads %j as a typed time: %j", (text, typed) => {
    expect(TYPED_TIME.test(text)).toBe(typed);
  });

  it("claims no complete market, and says that providers meet our criteria in one place", () => {
    // The home page said "every test. every provider" until 01/01/2027. We
    // leave some tests out.
    const market = /every test\. every provider/i;
    expect(stating(market).map(({ file, line }) => `${file}:${line}`)).toEqual(
      [],
    );
    // It also said that listed providers meet our criteria. The owner
    // confirmed on 02/01/2027 that every listed provider meets the four
    // listing rules on /how-we-rank, so that one sentence stands. Any other
    // page points at the rules.
    const vetting =
      /(?:meet|meets|pass|passes) our (?:full |strict )?(?:compliance|quality) (?:criteria|standards|checks)/i;
    expect([...new Set(stating(vetting).map(({ file }) => file))]).toEqual([
      "src/components/sections/DecisionInfrastructureSection.tsx",
    ]);
  });

  it("publishes the four listing rules and the review cycle the owner confirmed", () => {
    // Confirmed by the owner on 02/01/2027, with the instruction to leave
    // them as they are: four listing rules that every listed provider meets,
    // provider profiles re-checked at least quarterly, the biomarker library
    // and the regulatory pages reviewed each year, and a provider that fails
    // an accreditation check removed.
    const page = readFileSync(
      join(ROOT, "src/components/compliance/HowWeRank.tsx"),
      "utf8",
    ).replace(/\s+/g, " ");
    const rules =
      /const INCLUSION: readonly string\[\] = \[(.*?)\];/.exec(page)?.[1] ?? "";
    expect(rules.match(/"[^"]+",/g)).toHaveLength(4);
    for (const words of [
      "a provider must meet all four criteria below",
      "Samples processed in a UKAS-accredited ISO 15189 laboratory, or for clinic-based services, a CQC-registered facility.",
      "re-checked at least quarterly",
      "Biomarker library reviewed annually",
      "This page, privacy and terms reviewed at least annually",
      "Providers that fail an accreditation check",
    ])
      expect(page).toContain(words);
  });

  it("types the laboratory rule once, and says what a provider's entry shows", () => {
    // The first listing rule is about where samples are analysed. A provider
    // can meet it through a laboratory or clinic that another company runs,
    // and the record shows no UKAS or CQC entry under the names of two of the
    // nine providers. So no page says that we list only accredited providers,
    // or heads the four bodies "Our inclusion standard for providers", as the
    // discovery file for AI crawlers did until 01/01/2027.
    const claim =
      /inclusion standards? for providers|\b(?:only|all) (?:list|include|compare)s? (?:UKAS|CQC|accredited)/i;
    const found = stating(claim).map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
    const llms = readFileSync(join(ROOT, "src/discovery/llms.txt"), "utf8");
    for (const words of [
      "samples are processed in a UKAS-accredited ISO 15189 laboratory or, for clinic-based services, a CQC-registered facility",
      "A provider can meet it through a laboratory or clinic that another company runs.",
      "A claim we could not confirm is not listed.",
      "An empty list means we hold none, not that the provider has none.",
    ])
      expect(llms).toContain(words);
  });

  it("promises no rating for every provider", () => {
    // Six of nine providers have none, and a rating stops being shown 60 days
    // after its last check. Until 01/01/2027 every test page said that the
    // provider's page shows "what its rating is".
    const claim =
      /what its rating is|each provider's (?:Trustpilot )?rating|prices and Trustpilot rating/i;
    const found = stating(claim).map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("types no test price into a page, a component or its data", () => {
    // Ten category titles said "from \u00a339", "from \u00a349" and so on.
    // None matched the cheapest listed test: hormones said 39 where it was
    // 27, men's health 49 where it was 19. A price on a page comes from the
    // catalogue.
    const typing = lines
      .filter(({ file }) =>
        /^src\/(?:pages|routes|data|components|constants|lib\/seo)\//.test(
          file,
        ),
      )
      .filter(({ file }) => !/^src\/components\/(?:control|admin)\//.test(file))
      .filter(({ text }) => !/^\s*(?:\/\/|\*|\/\*)/.test(text))
      .filter(({ text }) => /\u00a3\s?\d/.test(text));
    expect(
      typing.map(({ file, line, text }) => `${file}:${line} ${text.trim()}`),
    ).toEqual([]);
  });

  /**
   * Until 31/12/2026 the cancer screening page said "Regular screening saves
   * lives" and "Catch cancer early when treatment is most effective", ten more
   * pages sold "early detection" or "peace of mind", and one called prenatal
   * tests "highly accurate". We compare tests. We promise no outcome and do not
   * sell by fear.
   */
  const OUTCOME_PROMISE = new RegExp(
    [
      "sav(?:es?|ing) (?:your |a )?li(?:fe|ves)|life-?saving",
      "early[- ](?:detection|warning|intervention)",
      "(?:catch|spot|detect)\\w* (?:[\\w'-]+ ){0,5}(?:early|earlier)\\b",
      "before (?:symptoms|it(?:'s| is) too late|it progresses|they become serious)",
      "peace of mind|provides? reassurance|reassurance about",
      "treatment is most effective|most treatable",
      "100 ?% (?:accura|reliab|certain)|(?:highly|most|fast,) accurate (?:tests?|results?|screening)",
      "(?:clinically|scientifically|medically) proven",
      "prevents? (?:\\w+ ){0,2}(?:disease|cancer|diabetes|illness)",
      "live longer|longer,? healthier life|silent killer",
      "take control of your health(?! today)",
      // The same, in the site's other languages.
      "sauve(?:r|nt)? des vies|d\u00e9tection pr\u00e9coce|tranquillit\u00e9 d.esprit",
      "salvan? vidas|detecci\u00f3n (?:temprana|precoz)|tranquilidad",
      "rettet leben|fr\u00fcherkennung|seelenfrieden",
      "salvan? (?:la )?vit[ae]|(?:diagnosi|rilevamento) precoce|tranquillit\u00e0",
      "dete[c\u00e7]\u00e3o precoce|tranquilidade|redt levens|vroege opsporing|gemoedsrust",
      "ratuj[ea] \u017cycie|wczesne wykry|spok\u00f3j ducha",
      "\u0627\u0644\u0643\u0634\u0641 \u0627\u0644\u0645\u0628\u0643\u0631|\u65e9\u671f(?:\u68c0\u6d4b|\u53d1\u73b0|\u767a\u898b)|\u633d\u6551\u751f\u547d|\u547d\u3092\u6551",
    ].join("|"),
    "i",
  );
  /** Where the words are a name, a denial or what a visitor says. */
  const NOT_A_PROMISE: Record<string, RegExp> = {
    // A kind of test, by its name.
    "src/components/sections/TestCategoriesSection.tsx":
      /Multi-cancer early detection tests/,
    "src/lib/medical-diagnosis-kit-boxes.ts": /viral early detection/,
    // Rules that recognise other people's words.
    "src/lib/blog/topic-relevance.ts": /\|early detection\|/,
    "src/lib/assistant/reply-guard.ts": /most accurate/,
    "supabase/functions/_shared/health-text.ts": /silent killer|peace of mind/,
    "supabase/functions/_shared/ai-words.ts": /\\blive longer\\b/,
    // How to prepare for a test.
    "src/data/categoryContent.ts": /for (?:the )?most accurate results/i,
  };

  it("promises no health outcome and does not sell by fear", () => {
    const found = stating(OUTCOME_PROMISE)
      .filter(({ text }) => !/^\s*(?:\/\/|\*|\/\*)/.test(text))
      .filter(
        ({ file, text }) =>
          !file.startsWith("src/components/control/") &&
          !file.startsWith("src/assets/") &&
          !NOT_A_PROMISE[file]?.test(text),
      )
      .map(({ file, line, text }) => `${file}:${line} ${text.trim()}`);
    expect(found.join("\n")).toBe("");
  });

  it("knows the promises it replaced, in every language, from plain facts", () => {
    for (const promise of [
      "Regular screening saves lives.",
      "Catch cancer early when treatment is most effective",
      "Identify health issues before symptoms develop",
      "Peace of mind",
      "Fast, accurate results.",
      "Take action to prevent heart disease",
      "Le d\u00e9pistage sauve des vies",
      "Die Vorsorge rettet Leben",
      "\u65e9\u671f\u767a\u898b",
    ])
      expect(OUTCOME_PROMISE.test(promise), promise).toBe(true);
    for (const fact of [
      "It does not rule cancer out.",
      "Take your blood sample before your morning dose.",
      "A collection fee applies before you book.",
      "early morning sample",
    ])
      expect(OUTCOME_PROMISE.test(fact), fact).toBe(false);
  });

  it("says nothing on a test card about review or GDPR for every test", () => {
    // The card's details listed "Clinical review available" and "GDPR
    // compliant" for all 765 tests. 24 record a review. The price by route
    // already names a review the buyer pays for.
    const card = readFileSync(
      join(ROOT, "src/components/cards/UniversalTestCard.tsx"),
      "utf8",
    );
    expect(card).not.toMatch(/Clinical review|GDPR|GP[- ]review/i);
  });

  it("shows no button that does nothing on the privacy policy", () => {
    const policy = readFileSync(
      join(ROOT, "src/components/compliance/PrivacyPolicy.tsx"),
      "utf8",
    );
    const buttons = policy.match(/<Button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.filter((tag) => !/onClick=|asChild/.test(tag))).toEqual([]);
  });
});
