// Rules for the words that pass between a visitor, Claude and the page.
//
//   1. removeIdentifiers takes names, contact details and reference numbers
//      out of a visitor's words before they go to the AI service.
//   2. urgentAdvice spots words that can describe an emergency, or something
//      a GP should see soon, and gives the advice to show first. It is a fixed
//      rule, so it works with no AI.
//   3. usableText checks what Claude wrote. Text that sounds like a
//      diagnosis, a promise, a price or a scare never reaches a visitor.
//   4. claimsAboutReader does the same for a chat reply, where general facts
//      about a condition are fine but a claim about the reader is not.
//
// Imports nothing, so Deno, Node and Vitest load it.

export const MEDICAL_DISCLAIMER =
  "This information is for educational purposes only and is not medical advice. myhealth checkup does not provide medical care, diagnosis, or treatment. Always discuss symptoms or test results with your GP or another qualified healthcare professional.";

/** Shown with every set of results. */
export const DOCTOR_ADVICE =
  "Speak to your GP if a symptom is new, getting worse or does not go away. Call NHS 111 if you need medical help quickly and it is not an emergency. Call 999 for severe or sudden symptoms.";

const NAME = "[A-Z][\\w'\u2019-]+";
const STREET =
  "Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Close|Court|Way|Place|Crescent|Gardens|Terrace|Square|Grove|Row|Mews";

const IDENTIFIERS: readonly (readonly [RegExp, string])[] = [
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, "[email removed]"],
  [/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]"],
  [
    /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/gi,
    "[number removed]",
  ],
  // A UK postcode. "Vitamin B12 5ug" has the same shape and is left alone.
  [
    /(?<!\bvitamin )\b[A-PR-UWYZ][A-HK-Y]?\d[A-HJKMNP-Y\d]?\s?\d(?!ug\b|ng\b)[ABD-HJLNP-UW-Z]{2}\b/gi,
    "[postcode removed]",
  ],
  [/\b\d{1,2}[/.-]\d{1,2}[/.-](?:19|20)?\d{2}\b/g, "[date removed]"],
  [
    /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(?:19|20)\d{2}\b/gi,
    "[date removed]",
  ],
  // Phone, NHS, card and account numbers: seven or more digits in a row.
  [/(?:\+|\b)\d(?:[\s().-]{0,2}\d){6,}\b/g, "[number removed]"],
  [
    new RegExp(
      `\\b\\d{1,4}[A-Za-z]?,?\\s+(?:${NAME}\\s+){1,3}(?:${STREET})\\b`,
      "g",
    ),
    "[address removed]",
  ],
  [
    new RegExp(`\\b(?:Mr|Mrs|Miss|Ms|Mx|Dr)\\.?\\s+${NAME}`, "g"),
    "[name removed]",
  ],
  [
    new RegExp(
      `\\b([Mm]y name(?:['\u2019]s| is)|[Ii](?:['\u2019]m| am) called)\\s+[^\\s,.;:!?]+(?:\\s+${NAME}){0,2}`,
      "g",
    ),
    "$1 [name removed]",
  ],
];

export interface CleanedText {
  text: string;
  /** How many details were taken out. */
  removed: number;
}

/**
 * A visitor's words on one line with the details that could identify them
 * taken out. It cannot catch every name, so each input also asks people not
 * to type any.
 */
export function removeIdentifiers(value: string): CleanedText {
  let text = value
    // eslint-disable-next-line no-control-regex -- control characters have no place in a prompt
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let removed = 0;
  for (const [pattern, label] of IDENTIFIERS) {
    removed += text.match(pattern)?.length ?? 0;
    text = text.replace(pattern, label);
  }
  return { text, removed };
}

// The situations London Ambulance Service lists for a 999 call
// (londonambulance.nhs.uk/calling-us/calling-999), a sudden, very painful
// headache (nhs.uk/symptoms/headaches) and too much medicine
// (nhs.uk/medicines/paracetamol-for-adults). All read 29/12/2026.
const EMERGENCY = new RegExp(
  [
    "chest (?:pains?|tightness|pressure|heaviness)",
    "(?:pains?|tightness|pressure|heaviness|squeezing) (?:in|across|on) (?:my |the )?chest",
    "tight chest",
    "(?:difficulty|trouble|struggl\\w+|hard)(?: to| with)? breath(?:e|ing)",
    "(?:cant|cannot|can not|unable to) (?:breathe|catch my breath)",
    "short(?:ness)? of breath",
    "having a (?:heart attack|stroke)",
    "slurred speech",
    "(?:face|mouth)(?: is| has)? (?:drooping|drooped|dropping|dropped)",
    "sudden(?:ly)? (?:weakness|numbness|numb|confusion|confused|loss of (?:vision|sight))",
    "(?:passed|passing|blacked|blacking) out",
    "collaps(?:ed|ing)",
    "unconscious",
    "(?:having|had|have) (?:a |an )?(?:fits?|seizures?)",
    "(?:bleeding|blood) (?:heavily|that wont stop|and it wont stop|will not stop|wont stop)",
    "(?:vomit|cough|throw)\\w* (?:up )?blood",
    "(?:tongue|throat|lips)(?: is| are)? swell\\w*",
    "(?:swollen|swelling)(?: of| in)?(?: my| the)? (?:tongue|throat|lips)",
    "anaphyla\\w+",
    "overdos\\w+",
    "too many (?:\\w+ ){0,2}(?:tablets?|pills?|painkillers?|capsules?|paracetamol|ibuprofen)",
    "too much (?:\\w+ )?(?:paracetamol|ibuprofen|insulin|medicine|medication)",
    "(?:worst|worst ever|thunderclap) headache",
    "sudden\\w* (?:\\w+ ){0,2}headache",
    "headache (?:\\w+ ){0,3}(?:suddenly|of my life)",
    "(?:cant|cannot|can not|unable to) (?:feel|move) (?:\\w+ )?(?:arms?|legs?|face|side)",
  ]
    .map((words) => `(?<!\\bno )\\b${words}\\b`)
    .join("|"),
);

// Symptoms NHS pages say a GP should see, some of them urgently: cancer
// symptoms, jaundice, type 1 diabetes and bleeding from the bottom
// (nhs.uk/conditions and nhs.uk/symptoms, read 29/12/2026). A blood test must
// not take the place of that visit.
const SEE_A_GP = new RegExp(
  [
    "lumps?",
    "blood (?:in|with) (?:\\w+ )?(?:poo|poop|stools?|wee|pee|urine|semen|phlegm)",
    "blood when i \\w+",
    "(?:rectal|unusual|vaginal) bleeding",
    "bleeding (?:from my (?:bottom|bum|back passage)|after sex|between periods|after (?:the |my )?menopause)",
    "black (?:poo|poop|stools?)",
    "jaundice\\w*",
    "yellow(?:ing)? (?:of )?(?:the |my )?(?:eyes?|skin|whites)",
    "(?:eyes?|skin) (?:\\w+ ){0,3}yellow",
    "unexplained weight loss",
    "(?:weight|lost weight|losing weight|weight loss) (?:\\w+ ){0,3}(?:without trying|for no reason)",
    "(?:new|changing|changed|growing|bleeding|itchy) mole",
    "mole (?:\\w+ ){0,4}(?:chang\\w+|grow\\w+|bleed\\w*|itch\\w*|bigger|darker)",
    "(?:difficulty|trouble|problems?|hard|painful|cant|cannot)(?: to| with)? swallow(?:ing)?",
    "thirsty (?:\\w+ ){0,8}(?:weight|pee\\w*|wee\\w*|urinat\\w+|toilet)",
    "(?:weight|pee\\w*|wee\\w*|urinat\\w+|toilet) (?:\\w+ ){0,8}thirsty",
  ]
    .map((words) => `(?<!\\bno )\\b${words}\\b`)
    .join("|"),
);

const CHILD =
  /\bmy (?:new ?born|baby|babys|toddler|infant|child|childs|children|kid|kids)\b|\bfor (?:a|my|our) (?:\w+ )?(?:baby|toddler|infant|child|kid)\b|\b(?:[1-9]|1[0-5]) (?:year|yr|month|week)s? old\b/;

const CRISIS =
  /\bsuicid|\bkill(?:ing)? my ?self\b|\bend(?:ing)? my (?:own )?life\b|\bself harm|\b(?:harm|hurt|cut)(?:ing|ting)? my ?self\b|\b(?:dont|do not|no longer) want to (?:live|be here|be alive|wake up)\b|\bbetter off dead\b|\bwant to die\b/;

export interface UrgentAdvice {
  /**
   * crisis: the person may be at risk of harming themselves.
   * emergency: 999 or NHS 111. gp: a GP should see it soon.
   * child: the words are about a baby or a child.
   */
  level: "crisis" | "emergency" | "child" | "gp";
  text: string;
}

/** The advice to put first when a visitor's words call for more than a test. */
export function urgentAdvice(value: string): UrgentAdvice | null {
  const words = value
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (CRISIS.test(words))
    return {
      level: "crisis",
      text: "If you are thinking about harming yourself, please talk to someone now. Call 999 or go to A&E if you are in danger. At any time you can call NHS 111 and choose the mental health option, or call Samaritans free on 116 123.",
    };
  if (EMERGENCY.test(words))
    return {
      level: "emergency",
      text: "Something you wrote can need urgent care. If it is happening now, or it came on suddenly, call 999. If you are not sure, call NHS 111 or use 111.nhs.uk. Please do not wait for a private test.",
    };
  if (CHILD.test(words))
    return {
      level: "child",
      text: "For a baby or a child, please speak to your GP or call NHS 111 before you order a test. Call 999 in an emergency. If you do order one, check the provider's age limit first.",
    };
  if (SEE_A_GP.test(words))
    return {
      level: "gp",
      text: "Please ask your GP about something you wrote, and ask for an urgent appointment. If you cannot get one, call NHS 111 or use 111.nhs.uk. A private test should not take the place of that visit.",
    };
  return null;
}

const CONDITIONS =
  "disease|disorder|deficien\\w+|syndrome|diabet\\w+|prediabet\\w+|cancer\\w*|an?aemi\\w+|h(?:ypo|yper)thyroid\\w*|infection|arthritis|pcos|menopaus\\w+|perimenopaus\\w+";

/** What generated text may not say, by the rule it breaks. */
const BANNED: Record<string, RegExp> = {
  diagnosis: new RegExp(
    `\\bdiagnos|\\byou(?:['\u2019]ve| have|['\u2019]re| are| may| might| could| probably| likely)\\b(?! a (?:strong )?(?:family )?history)(?: \\S+){0,4} (?:${CONDITIONS})\\b`,
    "i",
  ),
  risk: /\b(?:high|higher|increased|elevated|greater|raised) risk\b|\bat risk\b/i,
  certainty:
    /\b(?:rul(?:e|es|ed|ing) out|confirm\w*|prov(?:e|es|ed|en|ing)|guarantee\w*|definitive\w*|(?:show|tell) you (?:if|whether) you have)\b/i,
  treatment:
    /\b(?:cure[sd]?|prescri\w+|dosage|(?:stop|start|keep) taking|you should take|recommend taking)\b/i,
  reassurance:
    /\b(?:nothing to worry about|no need to (?:worry|see|speak|call)|(?:do not|don['\u2019]t) worry|(?:safe|fine|ok|okay) to (?:wait|ignore|leave|delay))\b/i,
  result:
    /(?<!\b(?:if|when|whether) )\byou(?:['\u2019]ve| have| may have| might have| could have| probably have) (?:an? )?(?:very )?(?:high|low|raised|poor|abnormal|normal)\b/i,
  official: /\b(?:NHS|NICE)\b/,
  figures: /[£$€%]|\bper ?cent\b|\bGBP\b|\b\d+ pounds\b/i,
  fear: /\b(?:deadly|fatal|life[- ]threatening|dangerous\w*|alarming\w*|serious(?:ly)?|severe(?:ly)?|silent killer|urgent(?:ly)?|immediately|too late)\b/i,
  markup: /https?:|www\.|\]\(|[*#_`<>{}|\\]/,
  placeholder: /\[[a-z]+ removed\]/i,
  unlisted: /\bthriva\b/i,
  machinery:
    /\b(?:system prompt|(?:my|these|previous) instructions|as an ai|language model|json)\b/i,
};

/** The rules a piece of generated text breaks, by name. */
export function textProblems(text: string): string[] {
  return Object.entries(BANNED)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}

const CHAT_CONDITIONS = `(?:${CONDITIONS}|(?:under|over)active thyroid|heart (?:attack|failure)|stroke|lupus|coeliac|(?:kidney|liver) (?:failure|damage)|leuka?emia|tumour)`;

/** What a chat reply may not say to the person reading it. */
const READER_CLAIMS: readonly RegExp[] = [
  // "You may have an underactive thyroid", but not "a diabetes test".
  new RegExp(
    `(?<!\\b(?:if|whether) )\\byou (?:may|might|could|probably|likely|definitely|clearly|almost certainly)(?: well)? (?:have|be) (?:\\S+ ){0,4}${CHAT_CONDITIONS}\\b(?! (?:blood |home )?(?:tests?|checks?|screen\\w*|profiles?|panels?|risk))`,
    "i",
  ),
  new RegExp(
    `\\byour (?:symptoms?|results?|levels?|numbers?|readings?|scores?)\\b[^.!?]{0,60}\\b(?:means?|suggests?|indicates?|points? to|sounds? like|looks? like|consistent with)\\b[^.!?]{0,40}\\b${CHAT_CONDITIONS}\\b`,
    "i",
  ),
  // "This shows you are diabetic", "I think you have anaemia".
  new RegExp(
    `\\b(?:(?:this|that|it|these|those|results?|symptoms?)\\b[^.!?]{0,40}\\b(?:means?|shows?|suggests?|indicates?|sounds?|looks?)|i (?:think|believe|suspect))\\b(?! (?:whether|if)\\b)[^.!?]{0,20}\\byou(?:['\u2019](?:ve|re)| have| are| may| might| could)\\b[^.!?]{0,40}\\b${CHAT_CONDITIONS}\\b`,
    "i",
  ),
  // Reading a result: "you have high cholesterol", "your levels are normal".
  /(?<!\b(?:if|when|whether|that) )\byou(?:['\u2019]ve| have) (?:an? )?(?:very )?(?:high|low|raised|elevated|abnormal|normal|healthy) (?:\w+ ){0,2}(?:cholesterol|sugar|glucose|iron|ferritin|thyroid|testosterone|vitamin|hba1c|levels?|results?|readings?|counts?)\b/i,
  /(?<!\b(?:if|when|whether) )\byour (?:\w+ ){0,2}(?:levels?|results?|readings?|numbers?|cholesterol|ferritin|iron|hba1c|tsh|sugar|glucose) (?:is|are|looks?|seems?) (?:\w+ )?(?:normal|fine|healthy|good|high|low|raised|abnormal)\b/i,
  /(?<!\b(?:if|whether) )\byou(?:['\u2019]re| are) (?:not )?at (?:\w+ )?risk\b/i,
  // Advice on medicine, and on waiting.
  /\b(?:you (?:can|could|should|may|need to)|(?:it is|it['\u2019]s) (?:safe|fine|ok|okay) to) (?:stop|start|skip|reduce|increase|change) (?:taking )?(?:your |the |an? )?(?:medic\w+|tablets?|pills?|dose|insulin|statins?|hrt|treatment)\b/i,
  /\b(?:safe|fine|ok|okay) to (?:wait|ignore|delay|carry on)\b/i,
  // False reassurance.
  /\bnothing to worry about\b|\bno need to (?:worry|see|speak|call|contact)\b|\byou (?:do not|don['\u2019]t) need to (?:see|speak to|call|contact) (?:a|your|the) (?:gp|doctor)\b|\byou(?:['\u2019]re| are) (?:perfectly |completely |probably )?(?:healthy|fine|in the clear)\b/i,
  new RegExp(
    `(?<!\\b(?:if|when|whether|unless) )\\byou (?:do not|don['\u2019]t) have (?:\\S+ ){0,3}${CHAT_CONDITIONS}\\b`,
    "i",
  ),
  // "A normal result rules out cancer", but not "no test can rule out cancer".
  new RegExp(
    `(?<!\\b(?:no|not|cannot|can['\u2019]t|never|doesn['\u2019]t|won['\u2019]t|don['\u2019]t)(?: \\w+){0,4} )\\b(?:rules? out|confirms?|proves?)\\b[^.!?]{0,60}\\b${CHAT_CONDITIONS}\\b`,
    "i",
  ),
];

/** True when a chat sentence diagnoses or falsely reassures its reader. */
export const claimsAboutReader = (sentence: string): boolean =>
  READER_CLAIMS.some((claim) => claim.test(sentence));

/** House style: one line, single spaces and commas in place of long dashes. */
export function tidyText(text: string): string {
  return text
    .replace(/\s*[\u2013\u2014]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.])/g, "$1")
    .trim();
}

/**
 * Generated text ready for a visitor, or null when it is the wrong length or
 * breaks a rule. Callers then use their own fixed sentence.
 */
export function usableText(
  value: unknown,
  { min = 20, max }: { min?: number; max: number },
): string | null {
  if (typeof value !== "string") return null;
  const text = tidyText(value);
  return text.length >= min &&
    text.length <= max &&
    textProblems(text).length === 0
    ? text
    : null;
}

/** "a", "a and b" or "a, b and c". */
export function joinWords(items: readonly string[]): string {
  return items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
