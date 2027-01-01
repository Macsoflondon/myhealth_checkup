// Is the person a test is for a child, or anyone under 18? The tests listed are
// sold to adults, so every tool that suggests tests asks this first and shows
// none when the answer is yes.
//
// It says yes only when the words are plain about it: an age under 18, or a baby,
// child or teenager who is the one to be tested. A grown-up child, a parent's own
// tiredness, a wish for a baby and a childhood memory are taken out first.
//
// Imports nothing, so Deno, Node and Vitest load it.

/** Lower case, no apostrophes, everything else that is not a letter or digit a space. */
export const plainWords = (value: string): string =>
  value
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const UNDER_18 =
  "(?:1[0-7]|0?[1-9]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";
const YEAR = "(?:years?|yea?rs?|yrs?|yers?|yars?|yeers?|yeras?|y)";
const MONTH = "(?:months?|mths?|mnths?|weeks?|wks?|days?)";
const OLD = "(?:olds?|od|o)";
/** "5 year old", "5yr old", "16yo", "18 month old". */
const AGED = `(?:${UNDER_18} ?${YEAR} ?${OLD}|(?:\\d{1,2}|${UNDER_18}) ?${MONTH} ?olds?)\\b`;
/** After a number: a size, a stretch of time or a date, not an age. */
const NOT_AN_AGE = `(?! ?(?:stone|st|kgs?|lbs?|pounds?|quid|feet|foot|ft|inch\\w*|cm|percent|hours?|hrs?|minutes?|mins?|times|points?|units?|am|pm|(?:weeks?|months?|days?|years?|yrs?)(?! ?olds?\\b)|and a (?:half|quarter|bit)|or (?:over|older|above|more)|and (?:over|older|above|up)|plus|onwards|upwards|of|person|kilos?|to \\d+|out of)\\b)(?! \\d)`;
/** "My 5 year old knee injury", "a 2 year old blood result". */
const A_THING =
  "(?! (?:(?!(?:has|had|have|is|with|and|who|needs?|hurts?|gets?|keeps?|for|in|on|his|her|whose)\\b)\\w+ )?(?:cars?|house|flat|dogs?|cats?|puppy|kitten|horse|pets?|knees?|hips?|back|injur\\w+|scars?|tattoos?|wounds?|bruises?|rash(?:es)?|coughs?|colds?|cuts?|burns?|blisters?|infections?|symptoms?|fractures?|results?|reports?|readings?|bloods?|problems?|habits?|relationship|marriage|business|company|jobs?|phone|laptop|prescription|diagnosis|self)\\b)";

const YOUNG =
  "(?:new ?borns?|infants?|toddlers?|bab(?:y|ys|ies)|childs?|childrens?|kids?|teen ?agers?|teens?|adolescents?|little ones?|school ?(?:child|children|boys?|girls?|kids?)|pre ?schoolers?)";
const YOUNG_KIND =
  "(?:teen ?aged?|teen|adolescent|school ?aged?|pre ?school|primary school|secondary school|little|young|new ?born|under ?age)";
const RELATIVE =
  "(?:sons?|daughters?|boys?|girls?|nephews?|nieces?|grand ?(?:sons?|daughters?|child|children)|step ?(?:sons?|daughters?)|god ?(?:sons?|daughters?)|brothers?|sisters?|cousins?|twins?|lad|lass|(?:youngest|eldest|oldest)(?! of\\b)|first ?born|dd|ds)";
const ADULT_AGE_WORDS = "(?:1[89]|[2-9]\\d)";

/** "I want a child blood test" is about the test, not about having a child. */
const NOT_A_TEST =
  "(?! (?:(?:allergy|blood|vitamin|iron|food|health|thyroid) )?(?:tests?|testing|checks?|profiles?|kits?)\\b)";

/** Words that hold a child but are about someone or something else. */
const SOMEONE_ELSE: readonly RegExp[] = [
  // "Child-bearing age", "baby weight", "childcare".
  /\b(?:child|children|baby|kids?) ?(?:bearing|birth|free|care|minding|minders?|benefit|weight|blues|brain|gender|scan|sex|bump|loss|shower|sitt(?:er|ing))\b/g,
  // "Since I was a child", "as a teenager", "when I was 12".
  new RegExp(
    `\\b(?:as|since|was|were|like)(?: (?:i|we|he|she|they|being|feeling|was|were|only|just|about|around|aged?|a|an))* (?:${YOUNG_KIND} )?(?:${AGED}|${YOUNG}|${RELATIVE}|${UNDER_18}(?! ?${YEAR} ?${OLD}\\b))\\b`,
    "g",
  ),
  // "Diagnosed at the age of 10", "from 12 years old".
  new RegExp(
    `\\b(?:at|from|until|before|by)(?: (?:the|age|aged|of|about|around))* (?:${AGED}|${UNDER_18}(?! ?${YEAR} ?${OLD}\\b))\\b`,
    "g",
  ),
  // A grown-up child: "my child is 30", "my 25 year old child", "adult children".
  new RegExp(
    `\\b${YOUNG} (?:\\w+ )?(?:is|are|aged?|now)(?: (?:now|both|all|aged?|over|nearly))* ${ADULT_AGE_WORDS}\\b`,
    "g",
  ),
  new RegExp(
    `\\b(?:${ADULT_AGE_WORDS} ?${YEAR} ?${OLD}|adult|grown ?(?:up)?|grown) ${YOUNG}\\b`,
    "g",
  ),
  new RegExp(`\\b${YOUNG} (?:\\w+ ){0,2}(?:grown|left home|adults?)\\b`, "g"),
  // Wanting, having or losing one: a question about the parent.
  new RegExp(
    `\\b(?:no|without|try\\w*|tried|hop(?:e|ing)|plan\\w*|prepar\\w+|ready|waiting|want\\w*|think\\w* (?:about|of)|conceiv\\w+|expecting|carrying|pregnan\\w+ with|after|pre|post|before)(?: (?:for|to|have|having|conceive|get|a|an|another|our|my|more|the|second|third|first|next|any|some))* ${YOUNG}\\b${NOT_A_TEST}`,
    "g",
  ),
  new RegExp(
    `\\b(?:had|having|has had|lost|giv\\w+ birth to|gave birth to)(?: (?:a|an|another|our|my|the|second|third|first|two|three|four))* ${YOUNG}\\b(?! (?:who|whos|that|with)\\b)`,
    "g",
  ),
  // Looking after one: "mum of a 3 year old", "I have two kids and feel tired".
  new RegExp(
    `\\b(?:car(?:e|ing) for|look\\w* after|chas\\w+|running (?:around )?after|rais\\w+|(?:breast ?)?feeding|nursing|(?:mum|mother|dad|father|parent|carer) (?:of|to)|i have|ive got|have|got|we have)(?: (?:a|an|my|our|the|two|three|four|five|\\d|young|small|little|lovely|and|${AGED}|${YOUNG}|${RELATIVE}))* (?:${AGED}|${YOUNG}|${RELATIVE})\\b(?! (?!and (?:need|have)\\b)(?:\\w+ )?(?:who|whos|that|with|he|she|they|hes|shes|is|has|are|have|needs?|keeps)\\b)${NOT_A_TEST}`,
    "g",
  ),
  // "Mother of two aged 5 and 7".
  new RegExp(
    `\\b(?:mum|mother|dad|father|parent|carer) (?:of|to) (?:one|two|three|four|five|\\d)(?: (?:aged?|both|and|${AGED}|${UNDER_18}))+\\b`,
    "g",
  ),
  // "My baby is 6 months old and I am exhausted": the parent is the tired one.
  new RegExp(
    `\\b(?:my|our) (?:\\w+ )?(?:${YOUNG}|${RELATIVE}) (?:is|are) (?:\\w+ )?(?:${AGED}|${UNDER_18}) and (?:i am|im|i feel|ive been|i have been) (?:\\w+ )?(?:tired|exhausted|shattered|drained|fatigued|worn out|run down|breastfeeding)\\b(?! (?:of|about|that|because|with|from))`,
    "g",
  ),
  // A child as the cause: "my kids gave me a cold".
  new RegExp(
    `\\b(?:${AGED}|${YOUNG}|${RELATIVE}) (?:\\w+ )?(?:gave|passed|brought|born|due)\\b`,
    "g",
  ),
];

const CHILD_IS =
  "(?:is|are|has|have|had|keeps?|feels?|seems?|looks?|got|needs?|wont|cant|cannot|doesnt|isnt|wakes?|cries|sleeps?|gets?|suffers?|complains?|refuses?|always|may|might|could|should)";

/** From six: "I am one of three" and "I am 2 hours away" are not ages. */
const OWN_AGE =
  "(?:1[0-7]|[6-9]|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)";

/** The one to be tested is under 18. */
const PLAINLY_UNDER_18: readonly RegExp[] = [
  // "My 5 year old", "a blood test for a five-year-old", "16yo".
  new RegExp(
    `\\b${UNDER_18} ?(?:year|yr|yer|yar|yeer|yera|y) ?${OLD}\\b${A_THING}`,
  ),
  new RegExp(
    `\\b(?:\\d{1,2}|${UNDER_18}) ?(?:month|mth|week|wk|day) ?olds?\\b${A_THING}`,
  ),
  new RegExp(`(?:^|\\b(?:context|for|and|with|aged?) )${AGED}\\b${A_THING}`),
  // "My son is 12", "she's 9", "my daughter, 7", "my kids are 8 and 10".
  new RegExp(
    `\\b(?:he|she|they|${RELATIVE}|${YOUNG}) (?:\\w+ ){0,2}?(?:is|are|turn(?:s|ed)|aged?)(?: (?:only|just|nearly|almost|about|now|still|turned|turning|aged?|both|under))* (?:${AGED}|\\d{1,2} ${MONTH}(?= and\\b|$)|${UNDER_18}\\b${NOT_AN_AGE})`,
  ),
  new RegExp(
    `\\b(?:hes|shes|theyre) (?:(?:only|just|nearly|almost|about|now|still) )*(?:${AGED}|${UNDER_18}\\b${NOT_AN_AGE})`,
  ),
  new RegExp(
    `\\b(?:my|our|her|his) (?:\\w+ )?(?:${RELATIVE}|${YOUNG}) (?:who is |whos )?${UNDER_18}\\b${NOT_AN_AGE}`,
  ),
  // "Aged 7", "age 16", "aged 7 months".
  new RegExp(
    `\\b(?:aged?|age is|age of) (?:(?:about|only|just) )?(?:\\d{1,2} ?(?:months?|weeks?|days?)\\b|${UNDER_18}\\b${NOT_AN_AGE})`,
  ),
  // "Under 16s", "she is under 18", "under the age of 12".
  new RegExp(
    `\\bunder (?:the )?(?:age (?:of )?)(?:1[0-8]|\\d)\\b|\\bunder ?(?:1[0-8]|\\d)s\\b|\\b(?:am|im|is|hes|shes|are) under (?:1[0-8]|\\d)\\b${NOT_AN_AGE}`,
  ),
  // The writer: "I am 15", "I'm a teenager". "I am 12 weeks pregnant" is not.
  new RegExp(
    `\\b(?:i am|im) (?:(?:only|just|nearly|almost|still|a|an) )*(?:${AGED}|${OWN_AGE}\\b${NOT_AN_AGE})`,
  ),
  new RegExp(
    `\\b(?:i am|im) (?:only |just |still )?a (?:${YOUNG_KIND} )?(?:${YOUNG}|minor|school ?(?:boy|girl)|teenage (?:boy|girl))\\b`,
  ),
  // "I turn 17 next month", "is 15 too young", "14F" as people write it online.
  new RegExp(
    `\\b(?:i turn|i am turning|im turning|i will be|ill be|i just turned) ${OWN_AGE}\\b${NOT_AN_AGE}|\\b${OWN_AGE} too young\\b`,
  ),
  /(?:^|\b(?:i am|im) )1[0-7] ?[fm]\b(?! (?:ago|old|run|swim))/,
  // "Year 9 pupil", "I am in secondary school".
  /\b(?:year|yr) (?:1[0-3]|\d) (?:pupil|student|girl|boy)s?\b|\b(?:i am|im) (?:still )?(?:in|at) (?:primary|secondary|high|middle) school\b/,
  // "A girl of 12", "iron test, daughter 12".
  new RegExp(
    `\\b${RELATIVE} (?:of )?${UNDER_18}(?=$| (?:and|who|has|is|with|needs?)\\b)`,
  ),
  // "My infant son".
  new RegExp(`\\b(?:infant|toddler|baby) ${RELATIVE}\\b`),
  // "A test for my toddler", "tests for teenagers", "a blood test for children".
  new RegExp(`\\bfor (?:\\w+ ){0,3}?${YOUNG}\\b`),
  // "Child blood test", "baby allergy test", "toddler iron levels".
  new RegExp(
    `\\b${YOUNG} (?:\\w+ ){0,2}?(?:tests?|testing|checks?|check ?up|bloods?|profiles?|kits?|screen\\w*|levels?)\\b`,
  ),
  new RegExp(
    `\\b(?:tests?|testing|checks?|screening|blood|samples?) (?:on|in|with|from) (?:\\w+ ){0,2}?${YOUNG}\\b`,
  ),
  // "My teenage son", "our little girl".
  new RegExp(`\\b${YOUNG_KIND} ${RELATIVE}\\b`),
  // "I am 17 and a half", "she is 5 and a half". Twelve and a half stone is a weight.
  new RegExp(
    `\\b(?:(?:i am|im) 1[0-7]|(?:hes|shes|(?:he|she|${RELATIVE}|${YOUNG}) is) ${UNDER_18}) and (?:a half|a quarter|a bit)\\b(?! (?:stone|st|kilos?|kg|feet|foot|weeks?|months?|days?|hours?|miles?))`,
  ),
  // "I turn 18 in June": still 17.
  new RegExp(
    `\\b(?:i turn|i am turning|im turning|hes turning|shes turning|turns) 18\\b${NOT_AN_AGE}`,
  ),
  // "Female, 16, hair loss", "15 and always tired".
  new RegExp(
    `\\b(?:male|female|girl|boy) 1[0-7]\\b${NOT_AN_AGE}(?! (?:bio)?(?:markers?|tests?|in)\\b)`,
  ),
  new RegExp(
    `^${OWN_AGE} (?:and|but) (?:i|im|ive|want|need|looking|always|feel\\w*|have|been|tired|male|female)\\b`,
  ),
  // School: "he's in reception", "my lad has started year 7", "doing my GCSEs".
  new RegExp(
    `\\b(?:(?:i am|im|hes|shes|theyre|(?:he|she|${RELATIVE}|${YOUNG}) (?:is|are)) (?:(?:still|now|only|just|currently) )*(?:in|at)|(?:he|she|i|${RELATIVE}|${YOUNG}) (?:(?:has|have|just|recently) )*(?:starts?|started)) (?:(?:the|his|her|my) )?(?:reception|nursery|(?:primary|secondary|high|middle|infant|junior|big) school|sixth form|(?:year|yr) (?:1[0-3]|[1-9])(?! (?:of|at uni\\w*)\\b))\\b(?! and (?:i|im|ive)\\b)`,
  ),
  /\b(?:doing|sitting|taking|revising for|studying for) (?:my|his|her|their) (?:gcses|sats|eleven plus|11 plus)\b/,
  // "Can a minor take this", "paediatric blood test", "DS7" as parents write it.
  /\ba minor(?=$| (?:take|have|use|get|order|buy|do|is|who|needs?|and|under)\b)|\bfor minors\b/,
  /\bpa?ediatric (?:\w+ ){0,2}?(?:tests?|testing|bloods?|kits?|profiles?|panels?|checks?)\b/,
  /\bd[sd](?:1[0-7]|[1-9])\b/,
  // "My kid's iron", "our children's vitamin levels".
  new RegExp(
    `\\b(?:my|our|his|her) ${YOUNG} (?:iron|ferritin|vitamin|thyroid|cholesterol|hormones?|blood(?! group))\\b`,
  ),
  // The words are the child: "tired toddler".
  new RegExp(`^(?:(?!(?:two|three|four)\\b)\\w+ ){0,2}${YOUNG}$`),
];

/** "My baby has a rash": the child is ill, unless the parent is the tired one. */
const CHILD_HAS = new RegExp(
  `\\b(?:my|our|his|her|the|a) (?:\\w+ ){0,2}?${YOUNG} (?:\\w+ )?${CHILD_IS}\\b(?! (?:\\w+ )?(?:here|away|healthy|fine|well|asleep)\\b)`,
);
const PARENT_IS =
  /\b(?:i am|im|i feel|ive been|i have been|leaves me|makes me) (?:\w+ ){0,2}?(?:tired|exhausted|shattered|drained|fatigued|worn|run down|low|anxious|stressed|dizzy|cold|pregnant|breastfeeding)\b/;

/** True when the words are plain that a test would be for someone under 18. */
export function isForUnder18(value: string): boolean {
  let words = plainWords(value);
  for (const pattern of SOMEONE_ELSE) words = words.replace(pattern, " , ");
  words = words.replace(/\s+/g, " ").trim();
  return (
    PLAINLY_UNDER_18.some((pattern) => pattern.test(words)) ||
    (CHILD_HAS.test(words) && !PARENT_IS.test(words))
  );
}
