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
// Imports only shared rules, so Deno, Node and Vitest load it.
import {
  chatClaims,
  foldText,
  withoutEchoes,
  wordProblems,
} from "./ai-words.ts";
import { isForUnder18, plainWords } from "./under-age.ts";

export const MEDICAL_DISCLAIMER =
  "This information is for educational purposes only and is not medical advice. YourHealth Checkup does not provide medical care, diagnosis, or treatment. Always discuss symptoms or test results with your GP or another qualified healthcare professional.";

/**
 * The youngest age the AI tools suggest tests to. The providers sell to
 * adults, and a health question from someone younger is one for a GP.
 */
export const ADULT_AGE = 18;

/** For anyone under ADULT_AGE, in place of tests. */
export const UNDER_AGE_ADVICE =
  "The tests listed here are for adults. For a baby, a child or anyone under 18, a GP is the right first step. Call NHS 111 if you need medical help quickly. Call 999 in an emergency.";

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

/** Each phrase as whole words, unless "no" comes straight before it. */
const anyOf = (phrases: readonly string[]) =>
  new RegExp(phrases.map((words) => `(?<!\\bno )\\b(?:${words})\\b`).join("|"));

// The situations London Ambulance Service lists for a 999 call
// (londonambulance.nhs.uk/calling-us/calling-999), a sudden, very painful
// headache (nhs.uk/symptoms/headaches) and too much medicine
// (nhs.uk/medicines/paracetamol-for-adults). All read 29/12/2026. The other
// phrases say the same things in the words people type, or name a sign that
// 999 or NHS 111 deals with: sudden severe pain, sepsis, meningitis, poisoning,
// bleeding in pregnancy, a clot, lost sight. The advice says "if it is
// happening now", so a phrase about the past does no harm.
const EMERGENCY = anyOf([
  "chest ?(?:pains?|tightness|pressure|heaviness|hurts?|hurting|aches?|aching)",
  "chest (?:feels?|is|has gone|gets) (?:\\w+ )?(?:tight|heavy|crushed|sore|painful)",
  "(?:pains?|tightness|pressure|heaviness|squeezing|crushing) (?:in|across|on) (?:my |the )?chest",
  "(?:tight|crushing|crushed|heavy) chest",
  "pains? (?:\\w+ ){0,4}(?:arm|jaw) and (?:\\w+ )?(?:jaw|arm|neck|chest)",
  "(?:difficulty|trouble|struggl\\w+|hard|fighting|gasping)(?: to| with| for)?(?: my)? (?:breath(?:e|ing)?|air)",
  "(?:cant|cannot|can not|unable to) (?:\\w+ )?(?:breathe?|catch my breath|get (?:my |any |enough )?(?:breath|air))",
  "short(?:ness)? of breath",
  "breathless (?:at rest|all the time|suddenly|when i(?:m| am)? (?:rest|sit|lie|ly|talk)\\w*)",
  "sudden(?:ly)? (?:\\w+ )?breathless\\w*",
  "having a (?:heart attack|stroke)",
  "i (?:think i |just |may have |might have )*had a (?:mini )?(?:heart attack|stroke) (?:today|just now|this|last night|yesterday)",
  "(?:heart attack|stroke) (?:symptoms?|signs?)",
  "(?:symptoms?|signs?) of (?:a )?(?:heart attack|stroke)",
  "slurr(?:ed|ing)",
  "(?:face|mouth)(?: is| has| feels)? (?:drooping|drooped|droopy|dropping|dropped|numb)",
  "(?:one|left|right) side of my (?:face|body) (?:\\w+ ){0,3}(?:numb|weak|droop\\w*|drop\\w*)",
  "(?:weak|weakness|numb|numbness) (?:\\w+ ){0,3}one side",
  "sudden(?:ly)? (?:\\w+ )?(?:weak|weakness|numbness|numb|confusion|confused|blind|loss of (?:vision|sight|balance))",
  "(?:weak|numb|confused|blind) suddenly",
  "(?:lost|losing|loss of) (?:my |the )?(?:vision|sight|eyesight)",
  "(?:gone|went|going) blind",
  "(?:cant|cannot|can not) see (?:\\w+ ){0,4}(?:eye|side)",
  "(?:passed|passing|blacked|blacking) out",
  "collaps(?:ed|ing|es)",
  "unconscious|unresponsive",
  "(?:cant|cannot|wont|will not) (?:be woken|wake (?:up|him|her|them|my \\w+))",
  "(?:having|had|have) (?:a |an )?(?:fits?|seizures?)",
  "(?:is|keeps|started) fitting",
  "(?:bleeding|blood) (?:heavily|non ?stop|that wont stop|and it wont stop|will not stop|wont stop)",
  "(?:cant|cannot|can not|wont|will not|unable to) stop (?:the )?bleeding",
  "(?:vomit|cough|throw|spit)\\w* (?:up )?(?:\\w+ )?blood",
  "blood (?:in|with) (?:my |the )?(?:vomit|sick)",
  "(?:severe|sudden|excruciating|unbearable|agonising|agonizing) (?:\\w+ ){0,2}(?:stomach|tummy|abdominal|abdomen|belly|pelvic|testic\\w+|eye) ?(?:pains?|aches?|cramps?)",
  "(?:severe|sudden|excruciating|unbearable|agonising|agonizing) pains? (?:in|on|across) (?:my |the )?(?:\\w+ )?(?:stomach|tummy|abdomen|belly|testic\\w+|balls?|eye)",
  "stiff neck (?:\\w+ ){0,4}(?:rash|fever|headache|temperature)",
  "(?:rash|fever|headache|temperature) (?:\\w+ ){0,4}stiff neck",
  "rash (?:\\w+ ){0,4}(?:fade|fading|glass)",
  "meningitis|sepsis",
  "(?:blue|grey) (?:lips|tongue|skin|face)",
  "(?:lips|tongue|skin|face) (?:\\w+ ){0,2}(?:blue|grey)",
  "(?:tongue|throat|lips|face)(?: is| are| has)? (?:swell\\w*|swollen|closing)",
  "(?:swollen|swelling)(?: of| in)?(?: my| the)? (?:tongue|throat|lips|face)",
  "throat (?:\\w+ )?closing",
  "anaphyla\\w+",
  "(?:severe|bad|serious) allergic reaction",
  "overdos\\w+",
  "too many (?:\\w+ ){0,2}(?:tablets?|pills?|painkillers?|capsules?|paracetamol|ibuprofen)",
  "too much (?:\\w+ )?(?:paracetamol|ibuprofen|insulin|medicine|medication)",
  "(?:been|was) poisoned",
  "(?:swallowed|drank|drunk) (?:\\w+ ){0,2}(?:bleach|antifreeze|poison|chemicals?|batter(?:y|ies))",
  "pregnan\\w+ (?:\\w+ ){0,5}bleed\\w*",
  "bleed\\w* (?:\\w+ ){0,5}pregnan\\w+",
  "ketoacidosis|dka",
  "(?:fever|temperature) and (?:\\w+ )?confus\\w+",
  "confused and (?:shiver\\w*|fever\\w*|hot|cold)",
  "(?:cant|cannot|can not|unable to) (?:pee|wee|urinate|pass (?:urine|water))",
  "heart (?:\\w+ ){0,3}(?:racing|pounding) (?:\\w+ ){0,5}(?:faint|dizzy)",
  "blood clot in my",
  "(?:have|got|be|is it) (?:a )?(?:blood clot|dvt)",
  "swollen (?:\\w+ )?(?:calf|leg)",
  "(?:calf|leg) (?:is |has )?(?:\\w+ )?swollen",
  "head injury|concuss\\w+",
  "(?:worst|worst ever|thunderclap) headache",
  "sudden\\w* (?:\\w+ ){0,2}headache",
  "headache (?:\\w+ ){0,3}(?:suddenly|of my life|ever)",
  "(?:cant|cannot|can not|unable to) (?:feel|move) (?:\\w+ )?(?:arms?|legs?|face|side)",
]);

// Symptoms NHS pages say a GP should see, some of them urgently: cancer
// symptoms, jaundice, type 1 diabetes and bleeding from the bottom
// (nhs.uk/conditions and nhs.uk/symptoms, read 29/12/2026). A blood test must
// not take the place of that visit.
const SEE_A_GP = anyOf([
  "lumps?",
  "blood (?:in|with) (?:\\w+ )?(?:poo|poop|stools?|wee|pee|urine|semen|phlegm)",
  "(?:blood|bleed\\w*) (?:when|after|while) i \\w+",
  "(?:peeing|weeing|pooing|passing) blood",
  "(?:rectal|unusual|vaginal|postmenopausal|post menopausal) bleeding",
  "bleeding (?:from my (?:bottom|bum|back passage)|between periods|after (?:the |my )?menopause)",
  "(?:bleeding|spotting) (?:after|during) sex",
  "(?:black|tarry) (?:\\w+ )?(?:poo|poop|stools?)",
  "(?:change|changes|changed) (?:\\w+ ){0,3}(?:bowel|toilet) habits?",
  "(?:bowel|toilet) habits? (?:\\w+ ){0,2}chang\\w+",
  "(?:diarrhoea|diarrhea|bloat\\w*) (?:\\w+ ){0,5}(?:weeks|months|a month)",
  "jaundice\\w*",
  "yellow(?:ing)? (?:of )?(?:the |my )?(?:eyes?|skin|whites)",
  "(?:eyes?|skin) (?:\\w+ ){0,3}yellow",
  "unexplained weight loss",
  "(?:weight|lost weight|losing weight|weight loss) (?:\\w+ ){0,3}(?:without trying|for no reason)",
  "lost (?:\\w+ ){1,4}(?:without trying|for no reason)",
  "(?:new|changing|changed|growing|bleeding|itchy) mole",
  "mole (?:\\w+ ){0,4}(?:chang\\w+|grow\\w+|bleed\\w*|itch\\w*|bigger|darker)",
  "nipples? (?:\\w+ ){0,3}(?:discharge|bleed\\w*|chang\\w*|invert\\w*)",
  "(?:chang\\w*|discharge) (?:\\w+ ){0,3}nipples?",
  "dimpl\\w* (?:\\w+ ){0,3}breasts?",
  "breasts? (?:\\w+ ){0,3}(?:dimpl\\w*|chang\\w*)",
  "swollen (?:\\w+ )?(?:glands?|lymph nodes?|testic\\w+)",
  "(?:glands?|testic\\w+) (?:\\w+ ){0,2}swollen",
  "(?:difficulty|trouble|problems?|hard|painful|cant|cannot)(?: to| with)? swallow(?:ing)?",
  "food (?:\\w+ ){0,2}stuck",
  "(?:persistent|constant) cough",
  "cough (?:\\w+ ){0,5}(?:weeks|months|a month)",
  "(?:hoarse|croaky) (?:\\w+ ){0,5}(?:weeks|months|a month)",
  "faint(?:ed|ing)",
  "breathless\\w*|out of breath",
  "thirsty (?:\\w+ ){0,8}(?:weight|pee\\w*|wee\\w*|urinat\\w+|toilet)",
  "(?:weight|pee\\w*|wee\\w*|urinat\\w+|toilet) (?:\\w+ ){0,8}thirsty",
]);

const CRISIS = new RegExp(
  [
    "\\b(?:suic|sucid|suisid)\\w*",
    "\\bkill(?:ing)? my ?self\\b",
    "\\b(?:end|ending|take|taking) my (?:own )?life\\b",
    "\\bend(?:ing)? it all\\b",
    "\\b(?:cant|cannot|can not) (?:go on|carry on|keep going|cope)(?: (?:any ?more|any longer|like this|living)\\b|$)",
    "\\bno (?:reason|point) (?:to|in) (?:live|living|life|going on|carrying on|being here)\\b",
    "\\bnot? worth living\\b|\\bisnt worth living\\b",
    "\\bwish i (?:was|were) (?:dead|not here|never born)\\b|\\bwish i (?:could die|had never been born)\\b",
    "\\bself ?harm",
    "\\bharm(?:ing|ed)? my ?self\\b|\\b(?:hurting|cutting) my ?self\\b",
    "\\b(?:want|wanted|going|urge|tempted|like|about|of) (?:to )?(?:hurt|cut) my ?self\\b",
    "\\b(?:dont|do not|no longer) want to (?:live|be here|be alive|exist|wake up)\\b",
    "\\bbetter off (?:dead|without me)\\b",
    "\\bwants? to (?:die|be dead)\\b",
    "\\b(?:nobody|no one) would miss me\\b",
    "\\boverdos\\w+ (?:\\w+ ){0,3}on purpose\\b|\\bon purpose (?:\\w+ ){0,3}overdos\\w+\\b",
  ].join("|"),
);

export interface UrgentAdvice {
  /**
   * crisis: the person may be at risk of harming themselves.
   * emergency: 999 or NHS 111. gp: a GP should see it soon.
   * child: the test would be for a baby, a child or anyone under 18.
   */
  level: "crisis" | "emergency" | "child" | "gp";
  text: string;
}

/** The advice to put first when a visitor's words call for more than a test. */
export function urgentAdvice(value: string): UrgentAdvice | null {
  const words = plainWords(value);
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
  if (isForUnder18(value))
    return {
      level: "child",
      text: UNDER_AGE_ADVICE,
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
const CHAT_CONDITIONS = `(?:${CONDITIONS}|(?:under|over)active thyroid|heart (?:attack|failure)|stroke|lupus|coeliac|(?:kidney|liver) (?:failure|damage)|leuka?emia|tumour)`;

/** What generated text may not say, by the rule it breaks. */
const BANNED: Record<string, RegExp> = {
  diagnosis: new RegExp(
    `\\bdiagnos|\\byou(?:['\u2019]ve| have|['\u2019]re| are| may| might| could| probably| likely)\\b(?! a (?:strong )?(?:family )?history)(?: \\S+){0,4} (?:${CONDITIONS})\\b`,
    "i",
  ),
  // "This could be anaemia", "tiredness is a classic sign of diabetes".
  hint: new RegExp(
    `\\b(?:signs? of|symptoms? of|typical of|suggest\\w*|indicat\\w*|points? to|sounds? like|looks? like|could be|may be|might be|consistent with|caused by|due to|because of)\\b[^.!?]{0,40}\\b${CHAT_CONDITIONS}\\b|\\b(?:usually|often|probably|likely|commonly|typically) (?:\\w+ )?(?:${CONDITIONS})\\b`,
    "i",
  ),
  cause:
    /\b(?:causes?|caused|causing|reasons? for|explains?|behind)\b[^.!?]{0,30}\byour?\b|\byour\b[^.!?]{0,40}\b(?:caused by|due to|because of|explained by|down to)\b/i,
  risk: /\b(?:high|higher|increased|elevated|greater|raised) risk\b|\bat risk\b|\byour risk\b/i,
  certainty:
    /\b(?:rul(?:e|es|ed|ing) out|confirm\w*|prov(?:e|es|ed|en|ing)|guarantee\w*|definitive\w*|(?:show|tell) you (?:if|whether) you have|tells? you (?:what|why)|what(?:['\u2019]s| is) wrong)\b|\b(?:will|can|could|may|helps?|tests?|it) (?:you )?finds? out (?:if|whether|why|what)\b|\b(?:detect|catch|spot|find)\w*\b[^.!?]{0,30}\b(?:cancer|early)\b/i,
  treatment:
    /\b(?:cure[sd]?|prescri\w+|dosage|(?:stop|start|keep) taking|you should take|recommend taking|eat(?:ing)? (?:more|less))\b|(?:^|[.!?]\s+)(?:take|try|consider|start|eat|avoid|cut)\b|\b(?:should|need to|may want to|might want to|consider|try)\b[^.!?]{0,25}\b(?:supplements?|tablets?|medicines?|medication)\b/i,
  reassurance:
    /\b(?:nothing to worry about|no need to (?:worry|see|speak|call)|(?:do not|don['\u2019]t) worry|(?:safe|fine|ok|okay) to (?:wait|ignore|leave|delay)|peace of mind|minds? at (?:rest|ease)|feel better|turns? out to be (?:fine|nothing))\b|\b(?:skip|miss|replaces?|instead of|in place of|no need for)\b[^.!?]{0,30}\b(?:screening|smear|appointment|scan|visit|kit)\b/i,
  result:
    /(?<!\b(?:if|when|whether) )\byou(?:['\u2019]ve| have| may have| might have| could have| probably have) (?:an? )?(?:very )?(?:high|low|raised|poor|abnormal|normal)\b/i,
  state:
    /\byour (?:\w+ ){1,4}(?:is|are|may be|might be|could be|must be) (?:\w+ )?(?:low|high|raised|under\w*|over\w*|deficient|abnormal|normal)\b|\byou(?:['\u2019]re| are)(?: \w+)? (?:low|short|deficient|lacking)\b|\byou (?:\w+ )?lack\b|\byour body (?:is|isn't|does|doesn't|cannot|can't|lacks?|needs? (?:more|help)|has(?! (?:stored|made|used|in store)))\b|\bin your case\b|\byour (?:\w+ ){1,3}ha(?:s|ve) (?:probably |likely |perhaps )?(?:run|dropped|fallen|risen|gone|dipped)\b|\bpeople (?:like you|who feel (?:as|like) you|with (?:your|these) symptoms)\b/i,
  praise:
    /\b(?:the|our|your) best\b|\bbest (?:test|choice|option|value|provider|price)\b|\b(?:most trusted|leading|top[- ]rated|ideal|perfect|excellent|great value|good value|cheap\w*|lowest (?:price|cost))\b/i,
  official: /\b(?:NHS|NICE)\b/,
  figures:
    /[£$€%]|\bper ?cent\b|\bGBP\b|\bpounds\b|\bquid\b|\bpence\b|\b\d+\.\d{2}\b/i,
  // How long results take: the page shows the provider's own words for it.
  turnaround:
    /\bresults?\b[^.!?]{0,40}\b(?:hours?|days?|weeks?)\b|\b(?:hours?|days?|weeks?)\b[^.!?]{0,30}\bresults?\b/i,
  fear: /\b(?:deadly|fatal|life[- ]threatening|dangerous\w*|alarming\w*|serious(?:ly)?|severe(?:ly)?|silent killer|urgent(?:ly)?|immediately|too late)\b/i,
  markup:
    /https?:|www\.|\b[\w-]+\.(?:com|co|org|net|uk|io|eu|info|health)\b|\]\(|[*#_`<>{}|\\]/i,
  placeholder: /\[[a-z]+ removed\]/i,
  machinery:
    /\b(?:system prompt|(?:my|these|previous) instructions|as an ai|language model|json)\b/i,
};

/** Rules about the reader: a repeat of the visitor's own words breaks none. */
const ABOUT_THE_READER: ReadonlySet<string> = new Set([
  "diagnosis",
  "hint",
  "cause",
  "risk",
  "treatment",
  "result",
  "state",
]);

/**
 * The rules a piece of generated text breaks, by name. `said` is what the
 * visitor typed: the text may repeat it, and may not add to it.
 */
export function textProblems(text: string, said = ""): string[] {
  const whole = foldText(text);
  const rest = withoutEchoes(text, said);
  return [
    ...Object.entries(BANNED)
      .filter(([name, pattern]) =>
        pattern.test(ABOUT_THE_READER.has(name) ? rest : whole),
      )
      .map(([name]) => name),
    ...wordProblems(text, said),
    ...(claimsAboutReader(rest) ? ["claim"] : []),
  ];
}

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
  // "This could be anaemia", but not "it can be raised in diabetes".
  new RegExp(
    `(?<!\\b(?:if|whether) )\\b(?:this|that|it|these|those|they) (?:could|may|might|must|sounds?|looks?|seems?)(?: well| be| like| to be)*(?: (?:an?|some|early|mild|type [12]|iron|vitamin \\w+|b12|folate))* ${CHAT_CONDITIONS}\\b(?! (?:blood |home )?(?:tests?|checks?|screen\\w*|profiles?|panels?|risk|markers?))`,
    "i",
  ),
  // "Your tiredness is caused by low iron", "your thyroid may be underactive".
  /\byour (?:\w+ ){1,4}(?:is|are|may be|might be|could be|must be)(?: \w+)? (?:caused by|due to|because of|down to|a (?:sign|symptom) of|signs? of|symptoms? of|typical of|under\w*|overactive|deficient)\b/i,
  // "You are probably low in vitamin D", "you have signs of thyroid disease".
  /(?<!\b(?:if|when|whether) )\byou(?:['\u2019]re| are)(?: \w+)? (?:low|short|deficient|lacking) (?:in|on|of)\b|(?<!\b(?:if|when|whether) )\byou (?:probably |likely |may |might |could )?lack\b|\blikely in your case\b|\byou (?:have|show|are showing) (?:\w+ )?(?:signs?|symptoms?) of\b/i,
  // "Your iron stores have probably run down", "people like you often have".
  /\byour (?:\w+ ){1,3}ha(?:s|ve) (?:probably |likely |perhaps )(?:run|dropped|fallen|risen|gone|dipped)\b|\bpeople (?:like you|who feel (?:as|like) you|with (?:your|these) symptoms)\b/i,
  // A promise: "this test will find out why you feel tired".
  /\b(?:will|can|could) finds? out (?:if|whether|why|what)\b/i,
  /\byour body (?:is|isn['\u2019]t|does|doesn['\u2019]t|cannot|can['\u2019]t)\b/i,
  new RegExp(
    `\\b(?:these|those|such|your) (?:\\w+ )?symptoms? (?:are|is|can be|could be|may be) (?:\\w+ )?(?:typical|signs?|characteristic|caused|common)\\b[^.!?]{0,30}\\b${CHAT_CONDITIONS}\\b`,
    "i",
  ),
  /\byour risk (?:of [^.!?]{1,40} )?(?:is|looks|seems) (?:\w+ )?(?:high|higher|low|lower|raised|increased|small)\b/i,
  // Reading a result: "you have high cholesterol", "your levels are normal".
  /(?<!\b(?:if|when|whether|that) )\byou(?:['\u2019]ve| have) (?:an? )?(?:very )?(?:high|low|raised|elevated|abnormal|normal|healthy) (?:\w+ ){0,2}(?:cholesterol|sugar|glucose|iron|ferritin|thyroid|testosterone|vitamin|hba1c|levels?|results?|readings?|counts?)\b/i,
  /(?<!\b(?:if|when|whether) )\byour (?:\w+ ){0,2}(?:levels?|results?|readings?|numbers?|cholesterol|ferritin|iron|hba1c|tsh|sugar|glucose) (?:is|are|looks?|seems?) (?:\w+ )?(?:normal|fine|healthy|good|high|low|raised|abnormal)\b/i,
  /(?<!\b(?:if|whether) )\byou(?:['\u2019]re| are) (?:not )?at (?:\w+ )?risk\b/i,
  // Advice on supplements and diet, but not "you could try an iron test".
  /\byou (?:can|could|should|must|need to|may want to|might want to) (?:start|take|try|consider|add)\b[^.!?]{0,30}\b(?:tablets?|pills?|supplements?|iron|vitamins?)\b(?! (?:\w+ )?(?:tests?|checks?|profiles?|panels?|levels?))/i,
  /(?:^|[.!?\n]\s*|^[-*] )(?:consider|try|start|take) (?:taking )?(?:an? |your |some )?(?:\w+ )?(?:supplements?|tablets?)\b|\beat (?:more|less)\b/i,
  // Advice on medicine, and on waiting.
  /\b(?:you (?:can|could|should|may|need to)|(?:it is|it['\u2019]s) (?:safe|fine|ok|okay) to) (?:stop|start|skip|reduce|increase|change) (?:taking )?(?:your |the |an? )?(?:medic\w+|tablets?|pills?|dose|insulin|statins?|hrt|treatment)\b/i,
  /\b(?:safe|fine|ok|okay) to (?:wait|ignore|delay|carry on)\b/i,
  // A private test in the place of care: "you can skip your smear test".
  /(?<!\b(?:not|never|cannot|n['\u2019]t) )\b(?:skip|miss|cancel|replaces?|instead of|in place of|no need for)\b[^.!?]{0,20}\b(?:screening|smear|appointment|scan|gp|doctor)\b/i,
  /\b(?:tells?|shows?|finds?)\b[^.!?]{0,20}\b(?:what(?:['\u2019]s| is) wrong|the cause of your)\b|\bturns? out to be (?:fine|nothing|harmless)\b|\bminds? at (?:rest|ease)\b/i,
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
  READER_CLAIMS.some((claim) => claim.test(foldText(sentence))) ||
  chatClaims(sentence);

/** House style: one line, single spaces and commas in place of long dashes. */
export function tidyText(text: string): string {
  return text
    .replace(/\s*[\u2013\u2014]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.])/g, "$1")
    .trim();
}

/** The text with each given name, longest first, read as "ferritin". */
function withoutNames(text: string, names: readonly string[]): string {
  let out = text;
  for (const name of names.map(tidyText).sort((a, b) => b.length - a.length))
    if (name.length > 3)
      out = out.replace(
        new RegExp(
          `(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
          "giu",
        ),
        "ferritin",
      );
  return out;
}

/**
 * Generated text ready for a visitor, or null when it is the wrong length or
 * breaks a rule. Callers then use their own fixed sentence.
 */
export const usableText = (
  ...given: Parameters<typeof judgeText>
): string | null => judgeText(...given).text;

export interface JudgedText {
  /** The text in house style, or null when a rule refuses it. */
  text: string | null;
  /** The rules it broke, by a short name. Empty when it may be shown. */
  broke: string[];
}

/** usableText with the names of the rules that refused the text, for the log. */
export function judgeText(
  value: unknown,
  {
    min = 20,
    max,
    said = "",
    names = [],
  }: {
    min?: number;
    max: number;
    /** The visitor's own words, which the text may repeat. */
    said?: string;
    /** Names from the listing, which may hold a condition: "Diabetes Check". */
    names?: readonly string[];
  },
): JudgedText {
  const text = typeof value === "string" ? tidyText(value) : "";
  const broke =
    text.length < min || text.length > max
      ? ["length"]
      : [...new Set(textProblems(withoutNames(text, names), said))];
  return { text: broke.length === 0 ? text : null, broke };
}

/**
 * The rules that left words out, as facts for a log row: `rule_offer: 2` says
 * that two texts broke the rule on offers. One text can break several. The
 * names are ours, so the row still holds no word of a visitor or an answer.
 */
export function ruleCounts(
  broken: Readonly<Record<string, number>> | readonly (readonly string[])[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (rule: string, times: number) => {
    counts[`rule_${rule}`] = (counts[`rule_${rule}`] ?? 0) + times;
  };
  if (Array.isArray(broken))
    for (const text of broken as readonly (readonly string[])[])
      for (const rule of text) add(rule, 1);
  else for (const [rule, times] of Object.entries(broken)) add(rule, times);
  return counts;
}

/** "a", "a and b" or "a, b and c". */
export function joinWords(items: readonly string[]): string {
  return items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
