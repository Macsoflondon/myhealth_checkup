import { existsSync, readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import registry from "./health-sources.json";

/**
 * Every health figure, age, interval, guideline and NHS programme in the
 * site's own copy has a UK source that somebody read, recorded in
 * health-sources.json. Until 01/01/2027 the copy held American guidance
 * ("every 4-6 years is typical"), ranges nobody could trace and "70% of immune
 * system is in your gut".
 *
 * To add or change such a sentence: read a UK source, write no more than it
 * says, and add the sentence here word for word. With no source, write the
 * sentence without the claim ("ask your GP", "your report shows the range").
 *
 * "says" holds what the page states, and it must back the whole sentence. Two
 * checks compare them: every figure in the sentence, and every condition,
 * marker or habit it names from a list, must stand in "says". A sentence that
 * joins facts from two pages has an entry for each page.
 *
 * What this cannot see: a claim in plain words with no figure, age, interval
 * or named body ("low vitamin D makes you tired"), a "says" that names the
 * right things and states something else about them, and a page that changed.
 */
interface Source {
  file: string;
  text: string;
  source: string;
  body: string;
  read: string;
  says: string;
}
const sources: Source[] = registry;

const ALLOWED_HOSTS = [
  // The NHS (trusts included), NICE, the government and Parliament.
  "nhs.uk",
  "nhsinform.scot",
  "nice.org.uk",
  "gov.uk",
  "parliament.uk",
  // UK professional bodies and charities.
  "bda.uk.com",
  "bhf.org.uk",
  "britishlivertrust.org.uk",
  "british-thyroid-association.org",
  "bsg.org.uk",
  "bssm.org.uk",
  "btf-thyroid.org",
  "cancerresearchuk.org",
  "coeliac.org.uk",
  "diabetes.org.uk",
  "heartuk.org.uk",
  "kidneycareuk.org",
  "labtestsonline.org.uk",
  "prostatecanceruk.org",
  "rcpath.org",
  "thebms.org.uk",
  "theros.org.uk",
  "ukkidney.org",
];
const allowedHost = (address: string) => {
  const { protocol, hostname } = new URL(address);
  return (
    protocol === "https:" &&
    ALLOWED_HOSTS.some(
      (host) => hostname === host || hostname.endsWith(`.${host}`),
    )
  );
};

/** Public copy. The hidden gap detector keeps its words in its function. */
const FOLDERS = [
  "src/data",
  "src/pages",
  "src/components",
  "src/routes",
  "src/config",
  "src/lib",
  "src/services",
  "src/utils",
  "src/api",
  "src/constants",
  "src/context",
  "src/design-system",
  "src/hooks",
  "src/i18n",
  "src/layouts",
  "src/types",
];
const FILES = [
  "supabase/functions/hidden-gap-detector/rules.ts",
  "src/locales/en.json",
];
/** Admin pages, generic controls, and words for a program or a model. */
const NOT_PUBLIC_COPY =
  /\/(?:__tests__|admin|auth|control|os|ui|ai-elements|mcp|assistant)\/|\.(?:test|spec|d)\.|\/pages\/(?:Admin|Control)|\/routes\/(?:admin|control|api)\b/;
/**
 * Company, legal and partner pages: figures about the company and the law.
 * src/lib/legal holds the words those pages share, such as how long a cookie
 * lasts.
 */
const NOT_HEALTH_COPY =
  /\/(?:AboutUsPage|MedicalReviewPage|ComplaintsPage|CookiePolicyPage|LegalPage|TermsConditionsPage|PartnersPage|PrivacyPolicy|FairTradingPolicy|ModernSlaveryStatement|AffiliateDisclosure|HowWeRank|SponsoredBadge)\.tsx$|\/lib\/legal\//;

const NUMBER =
  "(?:\\d+(?:\\.\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|few)";
const AGE =
  "(?:\\d\\d|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty)(?:-\\w+)?)";
const RANGE = `${NUMBER}(?:\\s?(?:-|\\u2013|to|or)\\s?${NUMBER})?`;
const CLAIM = new RegExp(
  [
    // A figure with a clinical unit.
    String.raw`\d\s?(?:[nµμmp]?mol|[nµμmp]?g|m?I?U|m[lL])\s?\/\s?(?:mol|[md]?[lL]|min)\b`,
    String.raw`\d\s?(?:micrograms?|mcg|µg)\b`,
    String.raw`\d\s?m[lL] a minute`,
    // A share of people, or of anything.
    String.raw`\d\s?(?:%|per ?cent)`,
    String.raw`\b(?:${NUMBER}) in (?:every )?${NUMBER}\b(?! (?:place|test|panel|sample|one|day))`,
    String.raw`\b(?:half|a third|a quarter|two[- ]thirds|three[- ]quarters|most|majority) of (?:all |the )?(?:UK |British |older |pregnant )?(?:adults|people|men|women|patients|cases|us)\b`,
    String.raw`\b(?:twice|${NUMBER} times) (?:as|more) (?:likely|common)\b`,
    // An age, or an age group.
    String.raw`\b(?:aged?|ages|over|under|above|from|after|before|around|age of|turn|turned) ${AGE}s?\b(?! ?(?:%|biomarkers|minutes|hours|characters|providers|tests|markers))`,
    String.raw`\b${AGE}(?:\+| or over| and over| or older| to ${AGE}\b| (?:-|\u2013) ?${AGE}\b)(?! (?:biomarkers|minutes|characters))`,
    // An interval or a schedule.
    String.raw`\bevery (?:${RANGE} )?(?:weeks?|months?|years?)\b`,
    String.raw`\b${RANGE} ?\+? (?:weeks?|months?|years?)\b(?! ago)`,
    String.raw`\b${RANGE}[- ](?:hours?|minutes?)\b(?=.*\b(?:fast|before|waking|test|sample)\b)`,
    String.raw`\b(?:annual(?:ly)?|yearly|once a year|twice a year|each year)\b`,
    // ("day 3 fertility" is a word the category matcher looks for in a name.)
    String.raw`\bday ${RANGE}\b(?! fertility$)`,
    String.raw`\b(?:before|between|by) \d\d? ?(?:am|pm)\b`,
    // How common something is.
    String.raw`\b(?:most|very|extremely|surprisingly) common(?:ly)?\b|\bleading cause\b|\b(?:un|under)diagnosed\b`,
    // A named guideline, body or programme, and what it advises.
    String.raw`(?<!Accessibility )\bguidelines?\b|\bUK guidance\b|\bNHS (?:Health Check|advice|guidance|says|advises|recommends|offers|invites|describes)\b|\b(?:The|the) NHS (?:says|advises|recommends|offers|invites|describes|does not)\b`,
    String.raw`\bBritish [A-Z]\w+ (?:Society|Foundation|Association|Trust)\b|\bBritish Society (?:for|of)\b|\bPublic Health England\b|\b(?:HEART|Diabetes|Coeliac) UK\b|\bKidney Care UK\b`,
    String.raw`\brecommend(?:s|ed)? (?:for|a|an|that|to|taking|testing|repeating|stopping|by)\b|\b(?:is|are|not|usually) recommended\b`,
    String.raw`\bscreening programmes?\b`,
  ].join("|"),
  // A sentence can open with its claim: "Every two years", "Over 50s".
  "iu",
);
/** In capitals only: "nice" is a word. */
const NICE = /\bNICE\b/;

/**
 * Sentences the pattern finds that state nothing about health. Each is here by
 * its words, so a change to one is looked at again.
 */
const NOT_A_HEALTH_CLAIM: RegExp[] = [
  // The name of a check, with nothing said about it.
  /^NHS Health Check$/,
  // What the hidden gap detector does.
  /^See which free checks the NHS offers at your age\b/,
  /\bA usual check here means what an NHS Health Check looks at\.$/,
  // An example of what a visitor might type into the test finder.
  /^I have felt very tired for three months\.$/,
  // A delivery time, which the test for typed times looks after.
  /^From the same day at some clinics to two weeks or more\b/,
  // The size of text on a screen.
  /^• Scalable text up to 200%$/,
  // What the site's own tools do: the finder, the gap detector, the analysis
  // and the chat answer nobody under 18 with tests.
  /^The tools on this site suggest tests only to people aged 18 or over\.$/,
  // Search keywords.
  /^preventive health screening, .*, preventive healthcare$/,
];

// One number with an optional unit. A text is tested word by word, so that no
// pattern repeats a repeat (GitHub's code scan refused the first version).
const STYLE_NUMBER = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:%|px|rem)?$/;
const isStyle = (text: string) =>
  text
    .trim()
    .split(/\s+/)
    .every((word) => STYLE_NUMBER.test(word)) ||
  /-\[|@media|@keyframes|translate/.test(text) ||
  // Class names open with a small letter. "An absolute rise of 5% in low-risk
  // adults" is a sentence.
  (/^[^A-Z]/.test(text) && /\b(?:flex|grid|absolute|rounded)\b.*-/.test(text));
const isHealthClaim = (sentence: string) =>
  (CLAIM.test(sentence) || NICE.test(sentence)) &&
  !isStyle(sentence) &&
  !NOT_A_HEALTH_CLAIM.some((pattern) => pattern.test(sentence));

const ENTITIES: Record<string, string> = {
  ndash: "\u2013",
  mdash: "\u2014",
  nbsp: " ",
  percnt: "%",
  lt: "<",
  gt: ">",
  amp: "&",
  apos: "'",
  quot: '"',
};
/** JSX text as the browser shows it. The parser keeps "50&ndash;74" as typed. */
const shownText = (text: string) =>
  text.replace(
    /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi,
    (typed, decimal?: string, hex?: string, name?: string) =>
      decimal
        ? String.fromCodePoint(Number(decimal))
        : hex
          ? String.fromCodePoint(parseInt(hex, 16))
          : (ENTITIES[name ?? ""] ?? typed),
  );

/** The sentences a file can show: its strings, its templates and its JSX text. */
function sentencesOf(source: string): string[] {
  const texts: string[] = [];
  const isText = (node: ts.Node): node is ts.JsxText =>
    ts.isJsxText(node) && node.text.trim() !== "";
  const template = (node: ts.TemplateExpression) =>
    node.head.text +
    node.templateSpans.map((span) => `{}${span.literal.text}`).join("");
  /** "a" + "b" as one text. Null when a part is not a text. */
  const joined = (node: ts.Expression): string | null => {
    if (ts.isParenthesizedExpression(node)) return joined(node.expression);
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isTemplateExpression(node)) return template(node);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      const [left, right] = [joined(node.left), joined(node.right)];
      return left === null || right === null ? null : left + right;
    }
    return null;
  };
  /** An element's words in reading order, with {} where a value stands. */
  const words = (node: ts.Node): string => {
    if (ts.isJsxText(node)) return shownText(node.text);
    if (ts.isJsxExpression(node))
      return node.expression ? (joined(node.expression) ?? "{}") : "";
    if (ts.isJsxElement(node) || ts.isJsxFragment(node))
      return node.children.map(words).join("");
    return "";
  };
  const visit = (node: ts.Node, inWords: boolean): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isJsxAttribute(node) && /class|style/i.test(node.name.getText()))
      return;
    if (ts.isExpression(node)) {
      const text = joined(node);
      if (text !== null) {
        texts.push(text);
        if (!ts.isTemplateExpression(node)) return;
      }
    }
    let inside = inWords;
    if (
      !inWords &&
      (ts.isJsxElement(node) || ts.isJsxFragment(node)) &&
      node.children.some(isText)
    ) {
      texts.push(words(node));
      inside = true;
    }
    // Words inside {...} or an attribute stand in no text above: they are read
    // on their own ("<div>Ask {old && <p>1 in 5 adults</p>}</div>").
    const apart = ts.isJsxExpression(node) || ts.isJsxAttribute(node);
    ts.forEachChild(node, (child) => visit(child, inside && !apart));
  };
  visit(
    ts.createSourceFile(
      "a.tsx",
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    ),
    false,
  );
  return texts
    .flatMap((text) =>
      text
        .replace(/\s+/g, " ")
        .trim()
        .split(/(?<=[.?!])\s+/),
    )
    .filter((sentence) => sentence.includes(" "));
}

const files = [
  ...FOLDERS.flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) =>
      `${folder}/${file}`.replaceAll("\\", "/"),
    ),
  ),
  ...FILES,
].filter(
  (file) =>
    (/\.tsx?$/.test(file) || FILES.includes(file)) &&
    !NOT_PUBLIC_COPY.test(file) &&
    !NOT_HEALTH_COPY.test(file),
);
const shown = new Map(
  files.map((file) => {
    const source = readFileSync(file, "utf8");
    // A translation file is one value, which reads as an expression.
    return [
      file,
      sentencesOf(file.endsWith(".json") ? `export default ${source}` : source),
    ];
  }),
);

const unsourced = (file: string, sentences: readonly string[]) => {
  const known = new Set(
    sources.filter((entry) => entry.file === file).map((entry) => entry.text),
  );
  return [
    ...new Set(
      sentences.filter(
        (sentence) => isHealthClaim(sentence) && !known.has(sentence),
      ),
    ),
  ].map((sentence) => `${file}: ${sentence}`);
};

describe("health statements in the site's copy", () => {
  it("reads the files that hold the copy", () => {
    expect(files.length).toBeGreaterThan(300);
    for (const file of [
      "src/data/categoryContent.ts",
      "src/data/compare/cancerBiomarkers.ts",
      "src/pages/FAQsPage.tsx",
      "src/components/testFinder/TestFinderQuiz.tsx",
      "src/routes/hidden-gap-detector.tsx",
      "src/hooks/useEnhancedComparison.ts",
      "src/locales/en.json",
      "supabase/functions/hidden-gap-detector/rules.ts",
    ])
      expect(shown.get(file)?.length, file).toBeGreaterThan(1);
  });

  it("each have a UK source in health-sources.json", () => {
    expect(
      [...shown].flatMap(([file, sentences]) => unsourced(file, sentences)),
    ).toEqual([]);
  });

  it("are still shown word for word where the registry says", () => {
    expect(
      sources
        .filter(({ file, text }) => !shown.get(file)?.includes(text))
        .map(({ file, text }) => `${file}: ${text}`),
    ).toEqual([]);
  });

  it("name an allowed source, the body, the day it was read and what it says", () => {
    const faults = sources.filter(
      ({ file, source, body, read, says }) =>
        !existsSync(file) ||
        !allowedHost(source) ||
        !body.trim() ||
        says.trim().length < 15 ||
        !/^20\d\d-\d\d-\d\d$/.test(read) ||
        Number.isNaN(Date.parse(read)),
    );
    expect(faults).toEqual([]);
    // A sentence that joins facts from two pages has an entry for each page.
    const keys = sources.map(
      ({ file, text, source }) => `${file}\n${text}\n${source}`,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});

const WORD_NUMBERS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  few: "few",
};
const UNIT_NAMES: Record<string, string> = {
  "%": "%",
  percent: "%",
  microgram: "\u00b5g",
  mcg: "\u00b5g",
};
const UNIT =
  /^(?:%|percent|micrograms?|mcg|[n\u00b5\u03bcm]?mol\/(?:l|mol)|[n\u00b5\u03bcm]?g\/[dm]?l|m[lg]|years?|months?|weeks?|days?|hours?|minutes?|am|pm)$/;
const unitOf = (word: string | undefined) => {
  if (!word || !UNIT.test(word)) return "";
  const single = word.replace("\u03bc", "\u00b5").replace(/s$/, "");
  return UNIT_NAMES[single] ?? single;
};
/**
 * The figures of a text, each with its unit: "every three to six months" gives
 * "3 month" and "6 month", and "once a year" gives "1 year". A number in a name
 * (B12, CA 19-9, HbA1c) is no figure. A number word counts with a unit or in
 * "one in five": "one of them" states no figure.
 */
const figuresOf = (text: string): string[] => {
  const words =
    text
      .toLowerCase()
      .replace(/\bca \d+-\d+/g, " ")
      .replace(/[a-z]+\d\w*/g, " ")
      .replace(/\bper cent\b/g, "%")
      .replace(/\b(?:yearly|annually|annual)\b/g, "every year")
      .match(/%|[a-z\u00b5\u03bc]+(?:\/[a-z]+)?|\d+(?:\.\d+)?|[.,;:()]/g) ?? [];
  const number = (word: string | undefined) =>
    word === undefined
      ? undefined
      : /^\d/.test(word)
        ? String(Number(word))
        : WORD_NUMBERS[word];
  return words.flatMap((word, at) => {
    if (/^(?:a|each|every|per)$/.test(word))
      return /^(?:year|month|week)$/.test(words[at + 1] ?? "")
        ? [`1 ${words[at + 1]}`]
        : [];
    const value = number(word);
    if (value === undefined) return [];
    // "2 to 3 months": the unit stands after the last number of the range.
    let next = at + 1;
    const joins = words[at - 1] === "between" ? /^and$/ : /^(?:to|or)$/;
    while (
      number(words[next]) !== undefined ||
      (joins.test(words[next] ?? "") && number(words[next + 1]) !== undefined)
    )
      next += 1;
    const unit = unitOf(words[next]);
    if (unit) return [`${value} ${unit}`];
    const inFive =
      (words[at + 1] === "in" && number(words[at + 2]) !== undefined) ||
      (words[at - 1] === "in" && number(words[at - 2]) !== undefined);
    return /^\d/.test(word) || inFive ? [value] : [];
  });
};

/** Conditions, markers, habits and signs a sentence can name. */
const NAMED = [
  "statin",
  "diabetes",
  "heart disease",
  "stroke",
  "blood pressure",
  "kidney",
  "liver",
  "hepatitis",
  "cirrhosis",
  "gallstone",
  "pancrea",
  "cystic fibrosis",
  "inflammatory bowel",
  "irritable bowel",
  "pelvic inflammatory",
  "endometriosis",
  "pregnan",
  "period",
  "ovarian",
  "prostate",
  "testic",
  "breast",
  "polyp",
  "colonoscopy",
  "ultrasound",
  "placenta",
  "hashimoto",
  "graves",
  "coeliac",
  "rheumatoid",
  "haemochromatosis",
  "restless legs",
  "underactive",
  "overactive",
  "iron",
  "b12",
  "folate",
  "vitamin d",
  "testosterone",
  "cortisol",
  "progesterone",
  "shbg",
  "amh",
  "psa",
  "ferritin",
  "tsh",
  "ft4",
  "ft3",
  "biotin",
  "hdl",
  "ldl",
  "triglyceride",
  "muscle",
  "weight",
  "obes",
  "hair",
  "anxiety",
  "swallow",
  "vomit",
  "constipation",
  "sweat",
  "driv",
  "breath",
  "gasp",
  "smok",
  "alcohol",
  "caffeine",
  "exercise",
  "ejaculation",
  "infection",
  "surgery",
  "stress",
  "medicine",
];
const named = (text: string) => {
  // "Sexual Medicine" is in a body's name, and a GP surgery is a place.
  const lower = text
    .toLowerCase()
    .replaceAll("society for sexual medicine", "")
    .replaceAll("gp surgery", "");
  return NAMED.filter((name) => new RegExp(`\\b${name}`).test(lower));
};

/** What a sentence states and none of its entries records. */
const notBacked = (entries: readonly Source[]) => {
  const said = new Map<string, string[]>();
  for (const { file, text, says } of entries) {
    const key = `${file}: ${text}`;
    said.set(key, [...(said.get(key) ?? []), says]);
  }
  return [...said].flatMap(([key, says]) => {
    const text = key.slice(key.indexOf(": ") + 2);
    const figures = new Set(says.flatMap(figuresOf));
    const names = new Set(says.flatMap(named));
    const missing = [
      ...figuresOf(text).filter((figure) => !figures.has(figure)),
      ...named(text).filter((name) => !names.has(name)),
    ];
    return missing.length ? [`${key} [${missing.join(", ")}]`] : [];
  });
};

describe("what the registry says", () => {
  it("holds every figure and every named condition of its sentence", () => {
    expect(notBacked(sources)).toEqual([]);
  });

  it("fails on lines that did not back their sentence until 01/01/2027", () => {
    const entry = (text: string, says: string): Source => ({
      file: "a.ts",
      text,
      source: "https://www.nhs.uk/",
      body: "NHS",
      read: "2027-01-01",
      says,
    });
    for (const [text, says] of [
      [
        "An overactive thyroid can cause anxiety",
        "Symptoms of an underactive thyroid include tiredness and low mood.",
      ],
      [
        "See your GP if you are falling asleep while driving.",
        "See a GP after months of trouble sleeping.",
      ],
      [
        "Chronic kidney disease often causes no symptoms.",
        "An eGFR as low as 60 may be normal with no other sign.",
      ],
      ["Offered every 3 years from age 50.", "Offered every 5 years from 50."],
      ["It affects 1 in 5 adults.", "It affects 1 in 6 adults."],
      ["A level below 25 nmol/L is low.", "A level below 25 mmol/L is low."],
    ])
      expect(notBacked([entry(text, says)]), text).toHaveLength(1);
    // Two entries for one sentence back it together.
    const both = "Testosterone and cortisol are highest in the morning.";
    const first = entry(both, "Testosterone is highest in the morning.");
    expect(notBacked([first])).toHaveLength(1);
    expect(
      notBacked([first, entry(both, "Cortisol is highest after waking.")]),
    ).toEqual([]);
  });

  it("reads a figure however it is written", () => {
    expect(figuresOf("every five years")).toEqual(figuresOf("5 years"));
    expect(figuresOf("over two to three months")).toEqual([
      "2 month",
      "3 month",
    ]);
    expect(figuresOf("then once a year")).toEqual(figuresOf("then yearly"));
    expect(figuresOf("18 per cent, 10 micrograms")).toEqual([
      "18 %",
      "10 \u00b5g",
    ]);
    expect(figuresOf("HDL above 1.0 mmol/L")).toEqual(["1 mmol/l"]);
    expect(figuresOf("between 7am and 11am")).toEqual(["7 am", "11 am"]);
    expect(figuresOf("From 2019 to 2023, 18% had it")).toEqual([
      "2019",
      "2023",
      "18 %",
    ]);
    expect(figuresOf("About one in five")).toEqual(["1", "5"]);
    expect(figuresOf("CA 19-9, CA125, HbA1c, B12: one of them")).toEqual([]);
  });
});

describe("who a test is for", () => {
  // Until 01/01/2027 the category pages asked "Who should consider these
  // tests?" and told a reader with a lump to "consider testing".
  const ADVICE =
    /\bwho should (?:consider|test|take|have)\b|\bconsider testing\b|\bshould (?:test|get tested|be tested)\b|\brecommended tests?\b/i;

  it("is described, and never told to a group of people", () => {
    expect(
      [...shown].flatMap(([file, sentences]) =>
        sentences
          .filter((sentence) => ADVICE.test(sentence))
          .map((sentence) => `${file}: ${sentence}`),
      ),
    ).toEqual([]);
    for (const said of [
      "Who should consider thyroid tests?",
      "Consider testing if you're experiencing any of these symptoms",
      "Women should test on specific days of their cycle",
    ])
      expect(ADVICE.test(said), said).toBe(true);
  });
});

describe("the check itself", () => {
  it("finds what the copy used to say", () => {
    for (const said of [
      "Yes, male factor contributes to around 40-50% of fertility issues.",
      "For those at average risk, every 4-6 years is typical.",
      "70% of immune system is in your gut",
      "Gut produces 90% of serotonin",
      "The UK has no PSA screening programme.",
      "Low vitamin D affects around 1 in 5 adults.",
      "Men aged 50 and over can ask their GP about a test.",
      "Adults over 30 seeking baseline health data",
      "Total testosterone below 8 nmol/L is generally considered low.",
      "Total Cholesterol: <5.0 mmol/L (<193 mg/dL)",
      "Generally, 3-6 months for monitoring.",
      "Retest every 3\u20136 months.",
      "Regular monitoring is recommended for men over 50.",
      "For accurate results, test before 10am.",
      "Avoid strenuous exercise 24 hours before testing.",
      "Iron deficiency is the most common nutritional deficiency worldwide",
      "Once or twice a year is usually enough for most adults.",
      "An absolute rise of 5% in low-risk adults.",
      // The claim opens the sentence, or its figure is in words.
      "Every month you wait makes it worse.",
      "Annual blood tests help.",
      "Most common in winter.",
      "Over 50s need a PSA test.",
      "Women over fifty need this test.",
      "It is for men aged forty to sixty.",
      "Half of adults have low iron.",
      "Smokers are twice as likely to have it.",
    ])
      expect(
        unsourced("a.ts", sentencesOf(`const a = ${JSON.stringify(said)};`)),
        said,
      ).toHaveLength(1);
  });

  it("reads JSX, templates and joined strings as the reader does", () => {
    const found = (source: string) => unsourced("a.tsx", sentencesOf(source));
    expect(
      found("<p>\n  It affects\n  <strong>1 in 5</strong> adults.\n</p>"),
    ).toEqual(["a.tsx: It affects 1 in 5 adults."]);
    // Inside a value in an element that has words of its own, and in an
    // element handed over as a property.
    expect(
      found("<div>Ask {old && <p>It affects 1 in 5 adults.</p>}</div>"),
    ).toEqual(["a.tsx: It affects 1 in 5 adults."]);
    expect(
      found("<div>Ask {all.map(() => <p>Test every 6 months.</p>)}</div>"),
    ).toEqual(["a.tsx: Test every 6 months."]);
    expect(
      found("<div>Ask <Card foot={<p>Test every 6 months.</p>} /></div>"),
    ).toEqual(["a.tsx: Test every 6 months."]);
    expect(found('<meta content="Test every 6 months." />')).toEqual([
      "a.tsx: Test every 6 months.",
    ]);
    expect(found("<p>It affects 50&#37; of adults.</p>")).toEqual([
      "a.tsx: It affects 50% of adults.",
    ]);
    expect(found("<p>For ages 50&ndash;74.</p>")).toEqual([
      "a.tsx: For ages 50\u201374.",
    ]);
    expect(found("const a = `${name} falls by 1% a year.`;")).toEqual([
      "a.tsx: {} falls by 1% a year.",
    ]);
    expect(found('const a = "Test every " + "6 months.";')).toEqual([
      "a.tsx: Test every 6 months.",
    ]);
  });

  it("leaves layout, prices and sync times alone", () => {
    const source = `
      <div className="w-[50%] max-w-[95%]" style={{ width: "50%" }}>
        Prices are checked about every 6 hours. It costs £49.
        Results take 2 to 5 working days. Ask your GP what it means.
      </div>`;
    expect(unsourced("a.tsx", sentencesOf(source))).toEqual([]);
  });

  it("does not take a seller, a foreign body or a copy of a UK host's name", () => {
    expect(allowedHost("https://www.nhs.uk/tests-and-treatments/")).toBe(true);
    for (const address of [
      "https://www.medichecks.com/blogs/",
      "https://www.cdc.gov/",
      "https://patient.info/",
      "https://notnhs.uk/",
      "https://nhs.uk.example.com/",
      "http://www.nhs.uk/",
    ])
      expect(allowedHost(address), address).toBe(false);
  });
});
