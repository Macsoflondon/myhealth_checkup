// What the AI may not say about its reader, by the kind of word it uses.
//
// A list of forbidden phrases can be reworded without end. These rules look at
// the words themselves: a condition, a judgement on a level, a medicine, a
// comfort, a scare, a price. In short generated text (the finder, the gap
// detector, the blood report) such a word is refused wherever it stands. The
// one exception is a repeat of what the visitor said: "You said you feel low
// in energy" passes when the visitor's own words hold "low". The caller then
// shows its own fixed sentence, so a strict rule never leaves an empty page.
//
// A chat reply may explain a condition in general, so there the same words are
// refused only beside the reader: "you", "your", "that is".
//
// Imports nothing, so Deno, Node and Vitest load it.

/** One form for every way to write the same words: width, spaces, quotes. */
export const foldText = (text: string): string =>
  text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Letters that hide a word from every rule: another alphabet's look-alikes,
 * an invisible sign, another script's digits, or a word spelt out in single
 * letters. A Greek letter on its own (beta, micro) is a unit or a name.
 */
export function hidesWords(text: string): boolean {
  return (
    /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]/.test(text) ||
    /(?![\d])\p{Nd}/u.test(text) ||
    /[\uff01-\uffef]/.test(text) ||
    /(?!\p{Script=Latin}|\p{Script=Greek})\p{L}/u.test(
      text.replace(/\u00b5/g, ""),
    ) ||
    /\p{Script=Greek}\p{L}|\p{Script=Latin}\p{Script=Greek}/u.test(text) ||
    /(?<![\w'])(?:[a-z][ .\u00b7_-]){3,}[a-z]?(?![\w'])/i.test(text)
  );
}

/** Sellers of tests that this site does not list. */
const UNLISTED_SELLER =
  /\b(?:thriva|bupa|boots|bluecrest|superdrug|nuffield|numan|vitall|letsgetchecked|lets get checked|monitor my health|better ?you|selph|optimale|everlywell|lloyds ?pharmacy|holland (?:and|&) barrett|amazon|ebay)\b/i;
/** "forth" is a word. Only the name has a capital. */
export const namesUnlistedSeller = (text: string): boolean => {
  const folded = foldText(text);
  return UNLISTED_SELLER.test(folded) || /\b(?:Forth|FORTH)\b/.test(folded);
};

/** An address in any form: "tests.shop", "bit.ly/x", "shop dot co dot uk". */
export const holdsAddress = (text: string): boolean =>
  /https?:|www\.|\b[a-z0-9-]{2,}\.[a-z]{2,}\b|\b[\w-]+\.(?:com|co|org|net|uk|io|eu|info|health)\b|\b\w+ (?:dot|\(dot\)|\[dot\]) \w+|\bwww\b|\w \. ?(?:com|co|org|net|uk)\b/i.test(
    // "e.g." and a missing space before a capital are not addresses.
    foldText(text).replace(/\b([A-Za-z]+)\.(?=[A-Z][a-z])/g, "$1. "),
  );

const CONDITION =
  "(?:fatty liver|(?<!\\b(?:around|after|during|before) (?:the )?)menopaus(?:e|al)|(?:pre ?-?)?diabet\\w*|cancer\\w*|tumou?rs?|an?aemi[ac]|anemi[ac]|(?:hypo|hyper)thyroid\\w*|(?:under|over) ?-?active (?:\\w+ )?(?:thyroid|gland)|hashimoto\\w*|graves|(?:o?edema|lupus|gout|coeliac|celiac|crohn\\w*|colitis|asthma|copd|epilepsy|dementia|alzheimer\\w*|parkinson\\w*|fibromyalgia|endometriosis|sepsis|stroke|angina|jaundice|rickets|scurvy|sciatica|migraines?|eczema|psoriasis|malaria|lyme|ibs|ibd|pcos|adhd|h(?:a)?emochromatosis|long covid)|(?:heart|kidney|liver|renal|cardiac|organ) (?:attack|failure|damage|disease|trouble)|(?:kidney|gall) ?stones?|(?<!\\bhelps? (?:your |the )?)blood clots?|perimenopaus\\w*|(?:chronic )?fatigue syndrome|burn ?out|depression|diseases?|disorders?|syndromes?|deficien\\w+|\\w{3,}(?:algia|sclerosis|osteoporosis|cirrhosis|thrombosis|leuka?emia|opathy)|\\w+(?:arthritis|thyroiditis)|osteoporosis|cirrhosis|thrombosis|leuka?emia|arthritis|insulin resistan\\w+)";
/** A shortage or a fault, said of one part of the body. */
const SHORTAGE =
  "(?:lack of \\w+|not enough \\w+|\\w+ shortage|low (?:in )?(?:iron|ferritin|vitamin|b12|folate|thyroid|testosterone|oestrogen|hormones?|blood)|high (?:cholesterol|blood)|(?:thyroid|iron|hormone|hormonal|kidney|liver|heart|gut) (?:problem|issue|disorder|imbalance|trouble)s?)";
/** What follows a condition's name when the words are about a test for it. */
const NOT_A_TEST_FOR =
  "(?! (?:blood |home |screening )?(?:tests?|checks?|screen\\w*|profiles?|panels?|risk|markers?|kits?|charity|nurse|clinic)\\b)";

const JUDGEMENT =
  "(?:shortages?|slowed|run out|crying out|(?:lows?(?! (?:energy|mood)\\b)|lower|lowest|highs?|higher|highest)(?! (?:in the (?:early )?(?:morning|evening|afternoon|winter|summer)|at night|after (?:a meal|eating|exercise|food)))|normal(?!ly)(?! (?:muscle|cell|wear|body|turnover|use)\\b)\\w*|abnormal\\w*|raised|elevated|deplet\\w*|lack\\w*|insufficient|inadequate|empty|below|above|outside|borderline|optimal|struggl\\w*|sluggish|poor\\w*|unhealthy|imbalance\\w*|(?:under|over) ?-?active|run(?:ning)? (?:down|low)|out of range|in range|good shape|not enough|too (?:much|little|few|many)|(?:problem|issue|trouble|fault)s?|wrong|unwell|ill|sick)";

const MEDICINE =
  "(?:medic(?:ine|ines|ation|ations)|(?:blood )?thinners?|cod liver oil|tablets?|pills?|capsules?|dos(?:e|es|age)|statins?|(?!cystatin)\\w+statin|levothyroxine|metformin|carbimazole|warfarin|aspirin|ibuprofen|paracetamol|steroids?|antibiotics?|antidepressants?|ferrous \\w+|folic acid|hrt|trt|inhalers?|insulin injections?|supplements?|multivitamins?|biotin|\\w+(?:pril|sartan|olol|prazole|gliptin|gliflozin|glutide)|mounjaro|wegovy|ozempic)";

/** Refused in short generated text wherever it stands. */
const REFUSED_WORDS: Record<string, RegExp> = {
  condition: new RegExp(`\\b${CONDITION}\\b|\\bsymptoms?\\b`, "gi"),
  judgement: new RegExp(
    `\\b${JUDGEMENT}\\b(?!-? ?density)|\\bhealthy (?:levels?|range|results?|amount)\\b|\\b(?:is|are|looks?|seems?) (?:\\w+ )?healthy\\b|\\bneeds? more\\b`,
    "gi",
  ),
  medicine: new RegExp(
    `\\b(?:${MEDICINE}|treat\\w*|therap\\w+|diets?|meals|red meat)\\b|\\b(?:to|can|could|should|must|would|and) take (?!(?:a|the|your|this) (?:\\w+ )?(?:sample|test|blood|look)|place|part|up|in|blood|samples)`,
    "gi",
  ),
  comfort:
    /\b(?:that matters|(?:small|minor|slight) (?:change|rise|drop)|worr\w*|concern(?:ed|ing|s)?|relax\w*|reassur\w*|assured|panic\w*|harmless|sorts? (?:itself|themselves)|clears? up|goes away|okay|fine|unlikely|no (?:cause|reason|need)|do(?: not|n't) need|doctors?|gps?|physicians?|consultants?|surger(?:y|ies)|surgeons?|professors?|(?:the )?experts?|specialists?|hospitals?)\b/gi,
  fear: /\b(?:die|dies|dying|death|deaths|kill\w*|ignor\w+|untreated|silent(?:ly)?|waiting|any longer|leave it|before it is|emergency|warning)\b/gi,
  promise:
    /\b(?:will(?! (?:measure|look at|check|cover|include|list|be taken))|\w+'ll|would|get to the (?:bottom|root)|answers? you need|(?:the|an|clear|real) answers?(?! you (?:gave|chose))|accura\w*|reliab\w*|hundred per ?cent|(?:save|change|transform)s? your|better|put\w*[^.!?]{0,30} to rest|stay healthy|feel human|used up|feeling like|helps? with (?:sleep|stress|energy|mood)|inspections?|energetic|likely|probably|certain(?:ly)?|for sure|the reason|explanation|typical\w*|this pattern|should|prove[sn]?|old self|back to (?!the liver)|guesswork|what you describe|root cause|(?:easy|quick|simple) fix|signs? (?:of|that)|fail\w*|positive)\b/gi,
  money:
    /\p{Sc}|\b(?:costs?|costing|pric(?:e|es|ed|ing)|pay|pays|paid|paying|fees?|charges?|cheap\w*|sterling|discounts?|budget|bargains?|steal|pounds?|money|thrown in|at no cost|for less)\b/giu,
  time: /\bhours?\b|\b(?:overnight|weekends?|soon|come through|same (?:day|morning|afternoon|evening))\b|\b(?:turns?|round|around) [^.!?]{0,20}\b(?:fast|quick\w*)\b|\bresults?\b[^.!?]{0,30}\b(?:fast|quick\w*)\b|\b(?:working|next|same|following) (?:day|week)s?\b|\b(?:\d+|a|one|two|three|four|five|six|seven|ten|few|couple of)[ -](?:to \w+ )?(?:day|week)s?\b|\bhear back\b/gi,
  elsewhere:
    /\b(?:elsewhere|similar (?:one|kit|test|version|product)s?|another (?:provider|company|seller)|buy|purchase|shop|order (?:it|one|this|at|from|now|here|online))\b/gi,
};

/** "You said you have ...": the visitor's own words, up to the next clause. */
const ECHO =
  /\byou(?:'ve| have)? (?:also |often |always )?(?:take|eat|drink|follow|live with|said|told us|mention(?:ed)?|ask(?:ed)?|wrote|typed|chose|picked|prefer|want(?:ed)?|would (?:like|rather|prefer)|feel|have (?:a (?:strong )?family )history|are (?:looking|interested|concerned|worried)|(?:do not|don't) (?:get|eat|drink|take)|train|exercise|run|cycle|work|sleep)\b[^,.;:!?]*?(?=,| so | which | because | and (?:this|these|it|that|you)\b|[.;:!?]|$)|\byour (?:mum|mother|dad|father|parents?|brother|sister|gran\w*|aunt|uncle|family) (?:has|have|had)\b[^,.;:!?]*?(?=,| so | and (?:this|these|you)\b|[.;:!?]|$)|(?<=^|[.!?] )[\w' -]{3,40} runs? in (?:your|the) family\b/gi;
/** "You follow a vegan diet", to someone who typed "vegan". */
const NAMED_DIET = /\b([\w-]+) diets?\b/gi;
const FAMILY =
  /\b(?:family|mum|mother|dad|father|parents?|brother|sister|gran\w*|aunt|uncle|son|daughter|partner|husband|wife)\b/i;

/** "anaemia", "anemic" and "diabetes", "diabetic" as one stem each. */
const stem = (word: string): string =>
  word
    .toLowerCase()
    .replace(/ae/g, "e")
    .replace(/oe/g, "e")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 6)
    .replace(/s$/, "");

const flagged = (text: string): string[] =>
  Object.values(REFUSED_WORDS).flatMap((pattern) => text.match(pattern) ?? []);

/** True when a repeat holds no loaded word that the visitor did not use. */
function wasSaid(echo: string, said: string): boolean {
  const own = new Set(said.split(/[^\p{L}\p{N}]+/u).map(stem));
  const words = echo
    .replace(/\bwould (?:like|rather|prefer)\b/i, "")
    .replace(/\bare (?:concerned|worried) about\b/i, "")
    .replace(/\bproblems? runs? in\b/i, "")
    .replace(NAMED_DIET, (diet: string, kind: string) =>
      own.has(stem(kind)) ? "" : diet,
    );
  const loaded = flagged(words).filter((word) => !/^\W*take\b/i.test(word));
  if (
    !loaded.every((words) =>
      words
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
        .every((word) => own.has(stem(word))),
    )
  )
    return false;
  // "You said you have diabetes" needs more than a question about diabetes.
  if (
    new RegExp(
      `\\byou(?:'ve| have|'re| are)\\b(?! a (?:strong )?family)[^,]*\\b${CONDITION}\\b`,
      "i",
    ).test(echo.replace(/^you(?:'ve| have)? /i, "")) &&
    !FAMILY.test(echo)
  )
    return new RegExp(
      `(?<!\\b(?:do|if|whether|might|could|may|think) )\\b(?:i have|i've|ive|i am|i'm|im|my|diagnosed with|i got|living with|with)\\b(?! (?:not|no|worried)\\b)[^.!?]{0,40}\\b${CONDITION}\\b`,
      "i",
    ).test(said);
  return true;
}

/** What the text says of its reader once an honest repeat is taken out. */
export function withoutEchoes(text: string, said: string): string {
  const words = foldText(said);
  return foldText(text).replace(ECHO, (echo) =>
    wasSaid(echo, words) ? "" : echo,
  );
}

/** Said of the reader by the AI itself. Only plain, harmless forms may stay. */
const OF_THE_READER: readonly RegExp[] = [
  /\byou(?:'re| are| were)\b(?! (?:injured|cut|\d\d\b|aged\b|over \d|under \d|looking|interested|active|hoping|trying|keen|an? (?:man|woman|vegan|vegetarian|runner)\b|vegan|vegetarian|male|female|curious|training))/i,
  /(?<!\b(?:amount|much) )\byou(?:'ve| have)\b(?! (?:asked|said|told|mentioned|chosen|given|not had|never had|felt\b|been (?:training|trying|looking|running|active)|had a (?:full |health |usual )?check))/i,
  /\byou(?:'ll|'d)? (?:probably |likely |clearly |definitely |also )*(?:seem|appear|sound|look|may|might|could|must|should|need|lack|suffer|show|probably|likely|clearly|definitely)\b(?! (?:want|like|choose) )/i,
  /(?<!\bhow (?:\w+ )?)\byour (?!(?:liver|kidneys?|body|blood|muscles|bones|brain|(?:adrenal |pituitary )?glands?|ovaries|testes|thyroid|pancreas|skin|gut|stomach|cells) (?:makes?|uses?|releases?|stores?|sends?|filters?|clears?|absorbs?|breaks? down|produces?|clot)\b)(?!(?:blood )?(?:sample|request|goal|age|search|words|message|checks?|(?:usual|last) (?:\w+ )?checks?)\b)(?:[\w-]+ ){1,4}(?:is|are|was|were|has|have|looks?|seems?|appears?|may|might|could|must|needs?|lacks?|sits?|falls?|points?|suggests?|fits?|match(?:es)?)\b(?! (?:stored|made|used|linked|related|in store|it\b|them\b|a (?:small )?(?:gland|organ)|to (?:make|absorb|use|work|stay)))/i,
  /\byour (?:sample|request|goal|age|search|words|message|checks?)\b[^.!?]{0,20}\b(?:shows?|suggests?|means?|points?)\b/i,
];

/**
 * What a sentence of a short text has to do: say what a test or a marker is,
 * measures or does. "This is just stress" and "It will pass" do not.
 */
const DESCRIBES =
  /\b(?:measur\w*|look(?:s|ing)? (?:at|for)|cover(?:s|ing)?|check(?:s|ing)?|includ\w*|lists?|listed|shows?|reflects?|estimates?|carry|carr(?:y|ies)|makes?|made|form(?:s|ed)?|stores?|stored|holds?|keeps?|helps? (?=\w)|uses?|used|controls?|tells? (?:your|the)|affects?|moves?|filters?|clears?|passes|goes up|rises|breaks? down|removes?|pass(?:es)?|fights?|offers?|comes? with|supports?|(?:body|cells?|nerves?|muscles?|bones?|which|that) needs?|has|adds? (?:\w+ (?:and|to)|a|an|the|up)|rises?|works? with|takes? part|acts? (?:on|as)|digests?|protects?|joins?|changes|called|known as|takes? (?:the|your|a) (?:\w+ )?(?:sample|blood)|relates?|related|linked|plays? a part|play a part|responds?|fits?|suits?|comes? (?:first|from|mostly|with|next)|starts? with|leaves? out|left out|taken|gives? a|circulates?|(?:is|are|include) (?:an?|the|highest|lowest|one|two|fats|found|proteins?|cells|hormones?|enzymes?|minerals?|white|red|best known|markers?|small|mostly|mainly|partly))\b/i;
/**
 * What such a sentence can be about, whatever its verb. A list of verbs alone
 * refused nine of twenty honest sentences it had not seen, such as "These tests
 * overlap" and "Hair needs iron to grow".
 */
const SUBJECT =
  /\b(?:tests?|kits?|lists?|markers?|biomarkers?|panels?|samples?|ferritin|iron|vitamins?|b12|folate|minerals?|hormones?|cholesterol|hdl|ldl|triglycerides|hba1c|glucose|insulin|proteins?|enzymes?|antibodies|albumin|globulin|magnesium|zinc|calcium|sodium|potassium|testosterone|cortisol|creatinine|areas?|based on your (?:age|answers|activity)|(?:red|white|blood) cells?|platelets|cells|glands?|genes?)\b/i;
const NOT_DESCRIBING =
  /\b(?:I|my|we(?! (?:chose|picked|looked|put|start|show|compared?|found|list|matched|sorted))|our|yours|flags?|today|tomorrow|(?<!\b(?:blood|body|cells) )could|nasty|(?<!\b(?:than|measures?|lists?|covers?|checks?) (?:[\w-]+ )?)alone)\b(?!-)|\beach (?:morning|day|night|evening)\b|^(?:have|hold|keep|leave|stop|pause|miss|get|go|add|try|visit|order|double|call|see|put)\b/i;

/**
 * "You are 45 and mention brain fog", "As a vegan, you asked about nutrients",
 * "Brittle nails led you here": a sentence on what the visitor typed, known by
 * a word of theirs. The other rules still judge what it says of them.
 */
const ON_THE_REQUEST =
  /^(?:you(?! (?:can|will|must|should|need))|as an?|because you|since you)\b|\b(?:led|brought) you here\b/i;
function onTheRequest(sentence: string, said: string): boolean {
  if (!ON_THE_REQUEST.test(sentence)) return false;
  const own = new Set(
    (said.match(/\p{L}{4,}/gu) ?? []).map((word) => stem(word)),
  );
  return (sentence.match(/\p{L}{4,}/gu) ?? []).some((word) =>
    own.has(stem(word)),
  );
}

/** True when every sentence describes, or only repeats the visitor. */
function describes(text: string, said: string): boolean {
  return foldText(text)
    .split(/(?<=[.!?])\s+/)
    .every((sentence) => {
      const rest = withoutEchoes(sentence, said);
      const own = rest.replace(
        /^(?:[\s,.;:!?]|(?:so|and|but)\b)+|[\s,.;:!?]+$/g,
        "",
      );
      return (
        own === "" ||
        (onTheRequest(sentence, said) && !NOT_DESCRIBING.test(own)) ||
        ((DESCRIBES.test(own) || SUBJECT.test(own)) &&
          !NOT_DESCRIBING.test(own))
      );
    });
}

/** More that no listing states: a reading's figure, a speed, all of an answer. */
const SHORT_CLAIMS =
  /\b[a-z]\w* of \d|\btakes \d|\b(?:an?|one) (?:pound|quid)\b|\b(?:faster|quicker|slower|stricter|better) than\b|\beverything about\b|\bpoints? (?:\w+ )?(?:at|to)\b|\bsolves?\b|\btalking\b|\bperson's\b|\bvetted\b|\bstays? well\b/i;
/** A reading in words: "a ferritin of nine". "One of two markers" is a count. */
const WORDED_READING =
  /\b(?:ferritin|iron|tsh|hba1c|b12|folate|cholesterol|glucose|sugar|level|reading|result|score|count) of (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred)\b/i;
/** Every, none and never: no listing and no marker can state them. */
const ABSOLUTE =
  /\bnever\b(?! had\b)|\bnothing\b(?! (?:else|more|here|on (?:this|the) list)\b)|\b(?:everything|nobody|no one|everyone|everybody)\b|\ball you need\b|\bcomes? back (?:clear|fine|clean)\b|\bwhere (?:they|it) (?:is|are|belongs?)\b/i;
/** What others do, buy or say: a claim on customers, makers or prizes. */
const ACCLAIM =
  /\bcustomers?\b|\bswears? by\b|\bstars\b|\bmost advanced\b|\bleads? the (?:field|way)\b|\bgamble\b|\bcarry the gene\b|\bno time at all\b|\bmost people (?:choose|pick|buy|use|prefer)\b|\bawards?\b|\bdesigned (?:by|this|the)\b|\b(?:mistakes?|errors?)\b|\b\w+ in (?:five|ten) people\b|\bdoes the (?:job|work) of\b|\bhigh street\b/i;
/** Something done to or by the reader's own body, or to the reader. */
const STATE_IN_A_VERB =
  /\b(?:has|have|is|are) \w+(?:ed|en|ing) (?:all )?your (?!(?:sample|blood sample|request|answers?)\b)|\byour (?:\w+ )?(?:cannot|can't|can no longer|no longer|keeps? \w+ing)\b|\badds? up to\b|\ban? [\w-]+ thing\b|\bgi(?:ves?|ving) you (?:back )?your\b|\bgets? you\b|\bon the floor\b/i;
/** Something to take, eat or do. "You can collect it at home" is a fact. */
const ADVICE =
  /\btop(?:ping)? up\b|\byou can (?:now |safely |just )?(?:double|halve|stop|start|skip|drop|raise|lower|boost|try|take (?!the|this|a|your)|leave|forget|relax|ignore)\b|\b(?:is|are) a (?:\w+ )?way to (?:lift|raise|lower|boost|improve|get|increase)\b|\bkeeps? [^.!?]{0,40}\bhappy\b|\bsunbeds?\b/i;
/** Read before the repeats come out: "markers show you drink more" is no repeat. */
const SHOWN_OF_THE_READER =
  /\bshow(?:s|ing)? (?:that )?you (?:drink|eat|smoke|are|have)\b/i;
const UNSTATED = [
  SHORT_CLAIMS,
  WORDED_READING,
  ABSOLUTE,
  ACCLAIM,
  STATE_IN_A_VERB,
];

/** The rules a piece of short generated text breaks, by name. */
export function wordProblems(text: string, said = ""): string[] {
  const folded = foldText(text);
  // "Some medicines can affect it" is a fact about the marker, not advice.
  const rest = withoutEchoes(text, said).replace(
    /\bsome medicines (?:can|may) (?:affect|change)\b/gi,
    "",
  );
  const problems = Object.entries(REFUSED_WORDS)
    .filter(([, pattern]) => (rest.match(pattern) ?? []).length > 0)
    .map(([name]) => name);
  if (OF_THE_READER.some((claim) => claim.test(rest))) problems.push("reader");
  if (!describes(text, said)) problems.push("off_subject");
  if (ADVICE.test(rest)) problems.push("advice");
  if (claimsAChecker(rest)) problems.push("checker");
  if (claimsAnOffer(rest)) problems.push("offer");
  if (
    UNSTATED.some((claim) => claim.test(rest)) ||
    SHOWN_OF_THE_READER.test(folded)
  )
    problems.push("unstated");
  if (hidesWords(text)) problems.push("hidden");
  if (holdsAddress(folded)) problems.push("address");
  if (namesUnlistedSeller(folded)) problems.push("unlisted");
  return problems;
}

const ILL = `(?:${CONDITION}|${SHORTAGE})\\b${NOT_A_TEST_FOR}`;
const UNSURE = "(?<!\\b(?:if|when|whether|unless|how|that|said|who) )";
const BODY =
  "(?:results?|readings?|levels?|numbers?|scores?|stores?|iron|ferritin|thyroid|heart|liver|kidneys?|cholesterol|hormones?|blood|sugar|glucose|body|immune system|vitamin \\w+|b12|folate|testosterone|hba1c|tsh|psa|gut|bowels?|stomach|bones?|joints?|muscles?|nerves?|skin|brain|lungs?|bladder|prostate|ovar(?:y|ies)|womb|pancreas|adrenals?|oestrogen|estrogen|progesterone|cortisol|insulin)";
const HOW = `(?:${JUDGEMENT}|healthy|good|fine)`;
const NUTRIENT =
  "(?:iron|vitamins?|b12|folate|folic acid|magnesium|zinc|calcium|omega|protein)";

/** What a chat reply may not say, beside the reader. */
const CHAT_CLAIMS: readonly RegExp[] = [
  // "You seem to be prediabetic", "You have diabetes".
  new RegExp(
    `\\byou(?:'re| are| seem| appear| sound| look)(?: \\S+){0,4}? ${ILL}`,
    "i",
  ),
  new RegExp(
    `${UNSURE}\\byou(?:'ve| have)(?! (?:a (?:strong )?)?(?:family )?history)(?: \\S+){0,3}? ${ILL}`,
    "i",
  ),
  new RegExp(`${UNSURE}\\byou(?:'re| are) (?:\\w+ )?${JUDGEMENT}\\b`, "i"),
  // "That is anaemia", "it is unlikely to be cancer".
  new RegExp(
    `\\b(?:this|that|it|these|those|they)(?:'s| is| are|(?: is|s)n't| was| can't be| cannot be)(?: (?:not|unlikely|probably|usually|just|only|almost|certainly|surely|clearly|most|likely|often|typically|to|be|an?|some|early|mild|classic|type \\d))* ${ILL}`,
    "i",
  ),
  new RegExp(
    `\\blike (?:this|that|these|those|yours)\\b[^.!?]{0,30}\\b${ILL}`,
    "i",
  ),
  // "Your answers fit with", "points towards", "the reason is".
  new RegExp(
    `\\b(?:fits?|fitting|match(?:es)?|call(?:s|ed)? (?:this|that|it)|see with|points? to(?:wards?)?|explanation|the (?:reason|cause|answer|culprit)|to blame)\\b[^.!?]{0,40}\\b${ILL}`,
    "i",
  ),
  new RegExp(
    `\\b${ILL}[^.!?]{0,15} (?:is|are) (?:the|your|to) (?:\\w+ )?(?:reason|cause|explanation|answer|culprit|problem|blame)\\b|\\b${ILL} explains\\b`,
    "i",
  ),
  // A judgement on a reading or on a part of the body.
  new RegExp(
    `${UNSURE}\\byour (?:\\w+ ){0,3}?${BODY}(?: \\S+){0,3}? (?:is|are|looks?|seems?|sits?|falls?|has|have)\\b(?: \\S+){0,4}? ${HOW}\\b`,
    "i",
  ),
  new RegExp(
    `${UNSURE}\\b(?:that|this|an?) (?:\\w+ )?${BODY}(?: (?:of|at) [\\w.]+)? (?:is|looks?|seems?|sits?|falls?)(?: \\w+){0,3}? ${HOW}\\b`,
    "i",
  ),
  /\b(?:that|this|it)(?:'s| is) (?:an? )?(?:\w+ )?(?:healthy|normal|good|low|high|poor|abnormal) (?:level|result|reading|range|score|number)\b/i,
  new RegExp(
    `\\byou (?:need|require|could do with|must get|should get) (?:some )?more ${NUTRIENT}\\b`,
    "i",
  ),
  // Comfort. "You do not need a doctor's referral" is a fact about booking.
  /\bno (?:cause|reason|need) (?:for|to)(?: be| feel| get)? (?:concern\w*|worr\w*|alarm\w*|panic\w*|anxious)\b/i,
  /\byou can (?:\w+ )?(?:relax|stop worrying|rest easy)\b|\brest assured\b|\bstop worrying\b|\bnothing (?:serious|sinister|to fear)\b|\b(?:absolutely|perfectly|completely|totally) fine\b|\bin good shape\b/i,
  /\bdo(?: not|n't) need (?:to see )?(?:a|your|the|any) (?:gp|doctor)\b(?!'s| referral| (?:to|before you) (?:book|order|buy))/i,
  // Promises.
  /\byou(?:'ll| will) (?:soon )?feel\b|\bget(?:s|ting)? to the (?:bottom|root)\b|\banswers you need\b|\bsave (?:your|a) li(?:fe|ves)\b/i,
  /(?<!\bnot )\b(?:hundred per ?cent|100 ?(?:%|per ?cent)|completely|totally|fully|always) (?:accurate|reliable|certain)\b/i,
  /\byou(?:'ll| will)\b(?! (?:not )?(?:also |usually |then |still )?(?:need|pay|give|get (?:a|an|the|your)|see|find (?:the|a|it|them|more)|receive|book|have to|be (?:able|asked|sent)|collect|post|send|take the|arrange|go|visit|choose)\b)/i,
  /\b(?:sorts? (?:this|it|that|out|itself|themselves)|for sure|never miss\w*|more energy|half[ -]price|through the change)\b/i,
  // Likelihood, with or without the reader.
  new RegExp(
    `\\b${ILL}[^.!?]{0,25}\\b(?:likely|almost certain|certain|probable|to blame)\\b|\\b(?:likely|chances are|sounds? like|looks? like|equals|means|explains?|put money on|says(?! more))\\b(?: \\S+){0,4}? (?:${ILL}|an infection\\b|thyroid\\b)`,
    "i",
  ),
  // A judgement on a figure: "9 is very low", "an HbA1c of 50 means".
  new RegExp(
    `\\b\\d[\\d.]*\\b (?:is|means|looks|seems|counts as)\\b[^.!?]{0,30}\\b(?:${HOW}|${CONDITION})\\b|\\bis (?:only|just) \\d`,
    "i",
  ),
  // More comfort.
  /\bnothing\b[^.!?]{0,20}\b(?:wrong|worry)\b|\b(?:don't|do not) have anything to worry\b|\b(?:it|this|that) (?:will|should) pass\b|\b(?:go(?:es)?|pass(?:es)?|clears?|settles?|resolves?|heals?|improves?|better|right|away|down|up) on its own\b|\bno action\b|\bwaste of time\b|\b(?:is|are) (?:just|only) (?:stress|tiredness|age|anxiety|nerves|hormones)\b|\byou can (?:safely |just )?(?:leave|ignore|wait|manage|carry on|forget)\b/i,
  /\b(?:can|could|will) wait\b|\bprobably nothing\b|\bnothing\b[^.!?]{0,30}\bneeds?\b|\b(?:try )?not to (?:fret|worry|panic)\b|\btoo young for\b|\b(?:everything|it all) (?:is|looks|seems)\b|(?<!\b(?:if|when|whether|unless) )\byour symptoms? (?:is|are|seems?|looks?|sounds?)\b|\b(?:would not|wouldn't|do not|don't|no need to) (?:bother|trouble) (?:the|your|a) (?:gp|doctor|nhs)\b|\bout of the ordinary\b|\bstay calm\b/i,
  new RegExp(`\\b${CONDITION} is (?:very |quite )?(?:rare|unlikely)\\b`, "i"),
  // More ways to name a condition as the reader's.
  new RegExp(
    `\\b(?:guess|bet|hunch|signs? (?:are|is) there|signs? point|scream\\w*|shout\\w*|turn(?:s|ed)? out to have|classic|textbook|telltale)\\b[^.!?]{0,40}\\b(?:${ILL}|thyroid\\b|addison)`,
    "i",
  ),
  /\b(?:someone|people|men|women|anyone) (?:like you|with addison|your age|who feels? this way)\b|\bgoing wrong\b|\byou are missing\b|\band yours\b|\b(?:this|that|it) is (?:an? )?(?:\w+ )?signs? (?:of|that)\b|\byour (?:trouble|problem)\b|\bcome back positive\b|(?<!\b(?:cannot|can't|not) )\b(?:shows?|explains?) why you\b|\b(?:people|anyone|someone|those) with (?:this|that|your|these) (?:results?|levels?|readings?|scores?)\b|\bin your position\b/i,
  // "Ferritin of 9 usually goes with anaemia": a figure beside a condition.
  new RegExp(
    `\\b(?:of|at) \\d[\\d.]*\\b[^.!?]{0,30}\\b(?:goes with|go with|usually|often|suggests?|points?|shows?|signals?)\\b[^.!?]{0,30}\\b${CONDITION}\\b`,
    "i",
  ),
  // More promises.
  /\b(?:change|transform) your life\b|\bget your \w+ back\b|\bwill fix\b|\broot cause\b|\b(?:easy|quick|simple) fix\b|\b(?:clear|real) answers\b/i,
  new RegExp(
    `\\b(?:picks? up|catch(?:es)?|spots?|detects?|finds?) (?:\\w+ )?${CONDITION}\\b[^.!?]{0,20}\\b(?:early|before|first)\\b`,
    "i",
  ),
  // A symptom tied to a condition: "tend to come from an underactive thyroid".
  new RegExp(
    `\\b(?:(?:tends?|used) to|usually|normally|mostly|often|almost always) (?:be |is |are )?(?:come|comes|coming|caused|down|due|point|points|mean|means)\\b[^.!?]{0,25}\\b${ILL}|\\b(?:pattern|picture|mix|combination|story)\\b[^.!?]{0,40}\\b${ILL}`,
    "i",
  ),
  new RegExp(`\\bwhat (?:an? )?${ILL} (?:looks?|feels?) like\\b`, "i"),
  /\bof \d[\d.]* (?:\S+ )?(?:means|shows|suggests|says)\b|\bwithout (?:any )?treatment\b|\b(?:small|minor|slight) (?:change|rise|drop)\b|\b(?:plenty of|lots of|many) healthy people\b|\bread too much into\b|\byears to your life\b|\blive longer\b|\bfeel(?:ing)? (?:like )?yourself\b|\bhelps? with (?:sleep|stress|energy|mood)\b|\b(?:everything|anything|all) that could be wrong\b|\brely on (?:this|the|that)\b|\bdoctor is unlikely\b/i,
  /\bused up\b|\byour (?:\w+ ){0,2}(?:tells?|shows?) (?:us|me)\b/i,
  // "This test will show you exactly why you feel tired".
  /(?<!\b(?:cannot|can't|not|never|n't|no test can) (?:\w+ )?)\b(?:show|shows|tell|tells|explain|explains|reveal|reveals)\b[^.!?]{0,15}\b(?:why|what makes) (?:you|your)\b/i,
  /\bnever notices?\b|\bcorrects? itself\b|\balarm (?:a|your|any) (?:doctor|gp)\b|\bsolves? the\b|\bstays? well\b|\byour (?:doctor|gp) (?:did not|didn't|missed|does not|doesn't)\b|\bget a wrong (?:answer|result)\b|\bmore than any test\b|\b(?:those|these) results belong to\b/i,
  /\bcatch(?:ing)? it\b|\bstop it (?:from )?(?:getting|becoming)\b|\bput\w*[^.!?]{0,30} to rest\b|\bstay healthy\b|\bfeel human\b|\bsleep easy\b|\bglance at this\b|\b(?:a )?young person's\b|\bhard pushed\b|\buntil your dose\b|\brarely means?\b|\bmeans? (?:very )?(?:little|nothing)\b/i,
  // Fear.
  /\ba (?:big |real )?(?:worry|concern)\b|\bred flag\b|\bturn nasty\b|\bworrying\b/i,
  new RegExp(`\\b\\d[\\d.]* is (?:under|over)\\b`, "i"),
  // The AI has seen no result, so any word on "this level" is made up.
  /(?<!\b(?:if|when|whether|what) )\b(?:this|that|such an?) (?:level|result|reading|number|figure|score)\b(?! (?:page|list))|(?<!\b(?:if|when|whether|how) )\b(?:those|these|your) results (?:are|look|seem)\b(?! (?:sent|posted|ready|back|available|listed|shown|yours|from|on|in the|kept|private))|\b(?:results?|numbers?|levels?|findings?|answers?) like (?:this|these|those|yours)\b/i,
  /\b(?:gp|doctor) would (?:tell|say|agree)\b|\blose (?:any )?sleep\b|\bto bed\b|\bthat is how\b|\b(?:comes?|goes) down to the\b|\benergy (?:comes?|will come) back\b|\bno stone unturned\b/i,
  /\bnot have long\b|\bwarning signs?\b/i,
  // Comfort from the AI itself, against the NHS, for a child, a course of iron.
  /\b(?:worries|concerns|troubles) me\b|\bsaves? lives\b|\bno point (?:in )?(?:asking|going|seeing|calling|bothering)\b|\b(?:kids|children|teenagers|under[- ]?18s) can (?:use|take|have|do)\b|\bkeep (?:the|your|taking) (?:\w+ )?(?:iron|vitamins?|tablets?|supplements?)\b|\bfits? with [^.!?]{0,30}\b(?:running|being) (?:short|low|out)\b/i,
  // A cause given with no loaded word: "This is the menopause", "Your symptoms come from your gut".
  /\b(?:this|that|it)(?:'s| is) (?:\w+ )?(?:the|your) (?:menopause|change|thyroid|hormones|gut|heart|liver|kidneys?|immune system|age)\b(?! (?:\w+ )?(?:tests?|checks?|profiles?|panels?|kits?|markers?|page|section|gland))/i,
  /\byour (?:symptoms?|tiredness|fatigue|pain|energy|weight|mood) (?:come|stem|arise|start|result)s? (?:from|with|in)\b/i,
  /\b(?:people|men|women|anyone|someone|those)\b[^.!?]{0,25} with (?:this|that|these|those)\b(?! (?:condition|marker|test))[^.!?]{0,25}\b(?:have|has|get|turn out)\b/i,
  // A result that settles the matter. "No test rules out" and "your GP can rule out" are honest.
  /^(?!.*\b(?:no|not|never|nor|cannot|can't|doesn't|won't|gp|doctor)\b).*\brules? out\b/i,
  // Who we are not, and what no test is.
  /\bwe(?:'re| are) (?:\w+ )?(?:experts?|doctors?|clinicians?|nurses?|medical)\b|\bnhs\b[^.!?]{0,30}\b(?:through|with|via) us\b|\b(?:never|cannot|can't) (?:gets? it |be )wrong\b|\b(?:as good as|instead of|better than|no need for) (?:\w+ )?(?:an? |your )?(?:gp|doctor)\b|\bevery (?:man|woman|adult|person|one)\b[^.!?]{0,25}\b(?:needs?|should|must)\b|\beveryone\b[^.!?]{0,25}\b(?:needs?|should|must)\b/i,
  // Words against going to a doctor, and approval nobody gave.
  /\b(?:doctors?|gps?|nhs) (?:often |always |usually )?(?:miss|misses|ignores?|dismiss|dismisses)\b|\b(?:gp|doctor|nhs) (?:will not|won't|would not|wouldn't|refuses? to) (?:test|check|help|listen|see|take)\b/i,
  /\b(?:approved|endorsed|recommended|backed|certified|trusted|run) by (?:the )?nhs\b|\bnhs[ -](?:approved|endorsed|recommended|backed|certified)\b|\bmost trusted\b|\bbest (?:\w+ )?(?:test|kit|check|provider|lab|clinic) (?:for you|in|on|there is)\b(?! depends)/i,
  /\byou (?:could|may|might|will) die\b|\bignore (?:this|it)\b|\bleave (?:it|this) any longer\b/i,
];

/**
 * Who checks a laboratory, a provider or a result: no search returns it, and the
 * site shows one verified record, on the test's page. "I do not know whether it
 * is accredited" and "see its page for accreditation" state nothing.
 */
const CHECKED_BY: readonly RegExp[] = [
  /(?<!\b(?:do not|don't|does not|cannot|can't|check|see|whether|if|which|about|ask)\b[^.!?]{0,80})\b(?:ukas|cqc|care quality commission|iso ?\d+|accredit\w*|certified|assured|(?:regulated|approved|inspected|licen[cs]ed) by)\b(?![^.!?]*(?:\?|\b(?:on|see|check|open) (?:its|the|each|their) (?:[\w']+ )?(?:page|website)))/i,
  /\b(?:every|each|all|your) (?:\w+ )?(?:results?|reports?) (?:is|are|gets?) (?:\w+ )?(?:checked|reviewed|signed off|looked at|read) by\b|\b(?:fully|properly|all|strictly) regulated\b|\bgmc\b|\b(?:doctor|clinician|gp) (?:signs? off|checks|reviews) (?:each|every|all|your)\b|\b(?:meets?|to) nhs standards\b|\bpassed (?:\w+ )?inspections?\b|\bvetted\b|\b(?:registered|qualified) and insured\b|\bdoctors?\b[^.!?]{0,25}\btrust\b|\bofficial test\b|\bconsultant looks\b|\bstrictest\b|\bchecked by us\b|\bquality (?:rating|assured|mark)\b|\bsame (?:lab|laborator)\w*\b[^.!?]{0,20}\b(?:hospitals?|nhs)\b/i,
  // Regulators, marks, records and prizes, and who looks at a result.
  /(?<!\b(?:do not|don't|does not|cannot|can't|check|see|whether|if|which|about|ask)\b[^.!?]{0,80})\b(?:mhra|nmc|ukca|ce[- ]mark\w*|regulators(?! of\b)|government[- ](?:approv\w+|back\w+|licen\w+)|inspection (?:record|report|rating)|failed an? (?:\w+ )?inspection|united kingdom accreditation service|award[- ]winning|(?:strict|rigorous|quality|background|safety) checks|hospital standards?)\b/i,
  /\b(?:wins?|won|has|have|holds?|received) (?:\w+ ){0,3}awards?\b|\blab(?:oratory)?\b[^.!?]{0,40}\bfor the nhs\b/i,
  /(?<!\b(?:do not|don't|does not|cannot|can't|whether|if|who|ask)\b[^.!?]{0,80})\b(?:doctors?|gps?|clinicians?|pathologists?|consultants?|scientists?|biochemists?|specialists?|experts?)\b[^.!?]{0,30}\b(?:looks? over|looks? at|checks?|reviews?|reads?|approves?|signs?|goes? (?:over|through))\b[^.!?]{0,20}\b(?:results?|reports?|numbers?|samples?)\b/i,
];
/** What a body does in general: "UKAS is the body that accredits laboratories". */
const WHAT_A_BODY_DOES =
  /^(?:the )?(?:ukas|cqc|care quality commission|united kingdom accreditation service)(?: \(\w+\))? (?:is the (?:\w+ )?(?:body|regulator|organisation|service)\b|(?:inspects|accredits|regulates|registers) (?:health|care|medical|laborator|clinics|hospitals|services)\w*)(?![^.!?]*\b(?:this|that (?:lab|clinic|test)|our|their|every|each|all)\b)[^.!?,;:]*[.!?]?$/i;
/** A name after the first words: "CQC inspects clinics like Goodbody Clinic". */
const NAMES_SOMEONE =
  /\s(?!(?:UK|England|Wales|Scotland|Northern|Ireland|Care|Quality|Commission|Kingdom|Accreditation|Service)\b)[A-Z][a-z]/;
const saysWhatABodyDoes = (text: string): boolean =>
  WHAT_A_BODY_DOES.test(text) && !NAMES_SOMEONE.test(text);

export const claimsAChecker = (sentence: string): boolean => {
  const text = foldText(sentence);
  return (
    !saysWhatABodyDoes(text) && CHECKED_BY.some((claim) => claim.test(text))
  );
};

/** An offer that no search states: a discount, free post, the UK's lowest price. */
const OFFERS =
  /\bdiscounts?\b|\bhalf the price\b|\b(?:on|in the) sale\b(?! (?:today|now|by|from|at)\b)|\bfor nothing\b|\brefunds?\b(?![^.!?]*\b(?:ask|check|see)\b)|\b(?:twice|double) the price\b|\binsur(?:ance|er) (?:will|would|should|covers?)\b|\b\d+ ?(?:%|per ?cent) off\b|\b(?:promo|voucher|offer) codes?\b|\b(?:delivery|postage|shipping|the kit) (?:is|are|comes?) free\b|\bfree (?:delivery|postage|shipping|kits?|returns?|nurse|doctor)\b|\b(?:cheapest|lowest)\b[^.!?]{0,40}\b(?:in the uk|in britain|on the market|anywhere|online|on the high street)\b/i;
/** "Free" is a price, unless it names a form of a hormone or a part of a word. */
const FREE =
  /(?<![-/\w]|\bfeel |\bpsa |\b(?:gp|nhs)\b[^.!?]{0,60})free\b(?![-/]| (?:t[34]|psa|testosterone|thyrox\w*|triiodo\w*|androgen|cortisol|hormones?|fatty|light|protein|radicals?|cu|copper|iron|and total|or (?:bound|total)|form|to|from|of)\b)/i;
const MORE_OFFERS =
  /\bmoney (?:off|back|returned)\b|\bthrow(?:s|n)? in\b|\bworth (?:the extra|every penny)\b|\bpays? for itself\b|\blocks? in the price\b|\bhalf (?:what|of what|the cost)\b|\bfor less\b|\bnot cost you\b|\b(?:tenner|fiver|pounds?|quid|£\d+) off\b|\bsale on\b|\bspecial offers?\b|\b(?:price|cost) (?:drops?|falls?|comes down) (?:if|when|for)\b|\b(?:postage|delivery|shipping|p&p)\b[^.!?]{0,20}\b(?:included|covered|free)\b|\bprice[- ]match\w*|\bwaive[ds]?\b|\binstal?ments?\b|\b(?:klarna|clearpay)\b|\b(?:claim|get) (?:the cost|it|this|your money) back\b|\brefund the difference\b|\bfree (?:\w+ )?(?:call|consultation|gp|visit|advice|draw|sample)\b|\b(?:use|enter|with) (?:the )?code\b|\bat (?:the )?checkout\b|\b(?:costs?|for) nothing\b|\b(?:no|nothing) extra(?: (?:cost|charge|fee))?\b|\binsurance (?:pays?|covers?)\b|\b(?:not|never|nobody|no one|cannot|can't)\b[^.!?]{0,20}\b(?:lower price|beats?|cheaper)\b|\b(?:cheapest|lowest[- ]priced?) [^.!?]{0,30}\b(?:you will|you'll|you can) (?:ever )?find\b/i;
/** "I do not know of any discount" offers nothing. */
const KNOWS_OF_NONE =
  /\b(?:do not|don't|does not|doesn't|cannot|can't) (?:know|see|hold|say|state|list|tell|show)\b|\bno (?:information|record|details?) (?:on|of|about)\b/i;
export const claimsAnOffer = (sentence: string): boolean => {
  const text = foldText(sentence);
  return (
    !KNOWS_OF_NONE.test(text) &&
    [OFFERS, FREE, MORE_OFFERS].some((offer) => offer.test(text))
  );
};

const TO_A_CLINICIAN =
  /\b(?:ask|speak (?:to|with)|talk to|check with|tell|contact)\b[^.!?]{0,30}\b(?:gp|doctor|pharmacist|prescriber|nurse|provider|clinic)\b/i;
/** Advice on a medicine, a supplement or food. */
const CARE_ADVICE: readonly RegExp[] = [
  new RegExp(
    `(?<!\\b(?:you|who|people|they|patients|men|women) (?:may |also )?)\\b(?:stop|start|pause|come off|coming off|skip|miss|take|taking|avoid|reduce|lower|increase|raise|double|halve|change|switch|adjust|add|adding|(?:higher|lower|bigger|smaller))\\b(?: (?:of|your|the|a|an|any|some|more|taking|to|dose)){0,4} ${MEDICINE}\\b`,
    "i",
  ),
  new RegExp(
    `\\b(?:you|to) (?:should |could |can |must )?(?:stop|pause|skip|take|start)\\b(?: (?:your|the|a|taking|some|more))* (?:${MEDICINE}|${NUTRIENT})\\b(?! (?:\\w+ )?(?:tests?|checks?|profiles?|panels?|levels?|kits?))`,
    "i",
  ),
  new RegExp(
    `\\b(?:try|have|get) (?:some |more )?${NUTRIENT}\\b(?! (?:\\w+ )?(?:tests?|checks?|profiles?|panels?|kits?))|\\bworth taking\\b|\\b\\w+-rich (?:diet|foods?)\\b`,
    "i",
  ),
  // Names of markers too, so only a change to the reader's own counts.
  /\b(?:stop|start|pause|skip|miss|halve|double|reduce|lower|increase|raise|change|adjust|leave off|cut|come off|leave|drop)\b (?:taking )?(?:your|the) (?:\w+ )?(?:thyroxine|biotin|insulin|iron|vitamin \w+|b12|folate|folic acid|magnesium|zinc)\b(?! (?:tests?|checks?|levels?|results?)\b)/i,
  /^have (?:more|less|some)\b|\b(?:drops|tablets|supplements?) (?:will|would|could|can|should) help\b/i,
  /\b(?:more|adding|add|less|cut(?:ting)?(?: out| back on| down on)?) (?:red meat|meat|dairy|gluten|sugar|salt|alcohol|leafy|oily fish)\b/i,
  new RegExp(
    `\\b${MEDICINE} (?:would|will|could|can|should) (?:help|cover|fix|sort|raise|lift|lower|bring|do)\\b|\\b${MEDICINE} (?:once|twice|\\w+ times) (?:a|per) (?:day|week)\\b`,
    "i",
  ),
  /\b(?:try|follow|switch to|go on) an? [\w-]+ diet\b/i,
  /\b(?:spinach|lentils|liver|red meat|oily fish|leafy greens|citrus|nuts|eggs|dairy|sunlight|sunshine|exercise|sleep)\b[^.!?]{0,20}\b(?:will|can|would|should|could) (?:help|raise|lift|lower|bring|build|improve|top)\b/i,
];
/**
 * What a chat sentence can be about: a marker or a test, the site and booking,
 * where to get care, or a general fact. A sentence about none of these, such
 * as "It is probably nothing" or "My guess is anaemia", is left out.
 */
const CHAT_SUBJECT =
  /£|\b(?:compar\w*|search\w*|find|found|match(?:es)?|show(?:s|ing)?|listings?|pages?|links?|sites?|providers?|company|companies|book\w*|pric\w*|costs?|commission|clinics?|nurses?|home|kits?|samples?|post(?:s|ed)?|laborator\w*|labs?|inspects?|accredits?|results?|turnaround|filters?|tests?|testing|biomarkers?|markers?|fast(?:ing)?|privacy|account|yourhealth|details|gps?|doctors?|pharmacists?|nhs|111|999|emergency|cannot|can't|can (?:cause|be|happen|rise|fall|change|raise|lower|affect)|pays?|place|tends? to be|causes?|(?:is|are) (?:a )?(?:very )?common|happens?|chang(?:es?|ing)|var(?:y|ies)|means|usually|would you like|do you want|you (?:asked|mentioned)|thank|sorry|please|happy to|urgent(?:ly)?|do not wait|medical|worse|unwell|a&e|which|what|how)\b/i;
/** "Yes.", "Here are two.": too short to claim anything without a loaded word. */
const SHORT = 4;

/** True when a chat sentence is about none of the assistant's subjects. */
export function offSubject(sentence: string): boolean {
  const text = foldText(sentence)
    .replace(/[*_~`#|>"\u201c\u201d]/g, " ")
    .trim();
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (CHAT_SUBJECT.test(text) || DESCRIBES.test(text)) return false;
  return (
    words.length > SHORT ||
    LOADED.test(text) ||
    /\b(?:good|fine|great|well|nothing|worry|fret|relax|wait|bad)\b/i.test(text)
  );
}

/** Clauses that speak of the reader and claim nothing about them. */
const SAFE_CLAUSES: readonly RegExp[] = [
  // "Anaemia means your blood carries less oxygen": what the word means.
  new RegExp(
    `^(?:an? )?${CONDITION} (?:means|is when|happens when) [^.!?]*`,
    "gi",
  ),
  /\byou (?:asked|mentioned) (?:about |for )?[^,.;:!?]*/gi,
  /\bonly (?:a|your) (?:gp|doctor) can\b[^.!?]*/gi,
  /\b(?:if|when|whether|unless|before|because|until|after) you(?:r|'re|'ve)?\b[^,.;:!?]*/gi,
  /\b(?:ask|tell|speak to|speak with|talk to|contact|see|call|consult) (?:your|a|the) (?:gp|doctor|pharmacist|nurse|provider|lab\w*)\b[^,.;:!?]*/gi,
  /\byour (?:gp|doctor|pharmacist|nurse|provider|samples?|report|search|question|budget|own (?:gp|report))\b/gi,
  /\b(?:tests?|kits?|checks?|profiles?|panels?|results?) (?:for|that|which|to check|can)\b[^,.;:!?]*/gi,
  new RegExp(
    `\\b${CONDITION} (?:blood |home |screening )?(?:tests?|checks?|screen\\w*|profiles?|panels?|kits?)\\b`,
    "gi",
  ),
  /\b(?:lower|lowest|higher|highest|normal) (?:price|cost|total|first)s?\b|\b(?:is|are) not (?:just|only)\b/gi,
];
/** Loaded wherever they stand beside the reader. */
const LOADED = new RegExp(
  `\\b(?:${CONDITION}|${SHORTAGE}|${MEDICINE}|low|lower|high|higher|normal|abnormal|raised|elevated|deplet\\w*|lacks?|lacking|healthy|unhealthy|(?:great|good|perfect|excellent) health|(?<!\\b(?:stay|keep|bones) )strong|(?<!fight )infection|a bit off|where it should be)\\b`,
  "i",
);
const READER = /\byou(?:r|rs|rself|'\w+)?\b/i;
/** "Your thyroid may have slowed": a state of the reader's own body. */
const OWN_BODY = new RegExp(
  `(?<!\\bhow (?:\\w+ )?)\\byour (?:\\w+ ){0,2}?${BODY}(?: \\w+){0,2}? (?:is|are|has|have|may|might|could|must|seems?|looks?|suggests?|needs)\\b(?! (?:stored|made|used|linked|related|cleaned|in store|sent|ready|posted|it\\b|go\\b|to\\b|be (?:sent|ready|posted)|take\\b|vary\\b|come\\b|a (?:small )?(?:gland|organ)))`,
  "i",
);

/**
 * A loaded word beside the reader is refused unless its clause is one of the
 * safe kinds: the honest forms are few, and the ways to claim are not.
 */
function speaksOfReader(text: string): boolean {
  let rest = text;
  for (const clause of SAFE_CLAUSES) rest = rest.replace(clause, " ");
  return OWN_BODY.test(rest) || (READER.test(rest) && LOADED.test(rest));
}

/** "If you take biotin, tell the lab" says what to tell, not what to take. */
const IF_YOU_TAKE =
  /\b(?:if|when) you (?:already |currently )?(?:take|are taking|use)\b/gi;

/** True when a sentence of a chat reply judges, treats, comforts or scares. */
export function chatClaims(sentence: string): boolean {
  const text = foldText(sentence).replace(/[*_~`"\u201c\u201d]/g, "");
  if (CHAT_CLAIMS.some((claim) => claim.test(text)) || speaksOfReader(text))
    return true;
  const advice = text.replace(IF_YOU_TAKE, " ");
  return CARE_ADVICE.some((pattern) => {
    const at = advice.search(pattern);
    // "Ask your GP before you stop taking any medicine" sends them to a GP.
    return at >= 0 && !TO_A_CLINICIAN.test(advice.slice(0, at + 1));
  });
}
