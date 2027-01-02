// A translation may change no figure. This file reads the figures of a text in
// each language of the site: digits, number words, the unit beside them, dates
// and ranges. rules.ts holds what else a translation may not change.
//
// A rule that is not sure refuses nothing. A refused translation leaves the
// English text on the page.
//
// Imports nothing, so Deno and Vitest load it.

// One digit at a time, so a long run of digits costs no more than its length.
const FIGURE =
  "\\d(?:(?:[.,\\u00a0\\u202f\\u066b\\u066c]| (?=\\d{3}(?!\\d)))?\\d)*";
const NUMBER = new RegExp(FIGURE, "g");
const PRICE = new RegExp(`£\\s*(${FIGURE})|(${FIGURE})\\s*£`, "g");
/** "26/10/2026" and "26.10.2026" are the same three figures. */
const DATE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g;

const westernDigits = (text: string) =>
  text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660));

/**
 * One form for a figure: "1,045.50" and "1.045,50" are 1045.5. The last sign is
 * a decimal one unless three digits follow it, as in "1,045".
 */
function plain(figure: string): string {
  const [, whole = figure, rest = ""] =
    /^(.*)[.,\u066b\u066c](\d+)$/.exec(figure) ?? [];
  const isDecimal =
    rest !== "" && (rest.length !== 3 || whole === "0") && rest.length < 5;
  const digits = (part: string) =>
    part.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!isDecimal) return digits(figure);
  const end = rest.replace(/0+$/, "");
  return end === "" ? digits(whole) : `${digits(whole)}.${end}`;
}

const numbersIn = (text: string): string[] =>
  (text.replace(DATE, "$1/$2/$3").match(NUMBER) ?? []).map(plain);
const pricesIn = (text: string): string[] =>
  [...text.matchAll(PRICE)].map((found) => plain(found[1] ?? found[2] ?? ""));

const UNITS =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
/** Whole names and short ones only: "marker" is not March. */
const MONTHS =
  "january february march april may june july august september october november december".split(
    " ",
  );
const ORDINALS =
  "first second third fourth fifth sixth seventh eighth ninth tenth".split(" ");
/** Words that another language may write as a figure or a number word. */
const OTHERS: Readonly<Record<string, readonly number[]>> = {
  once: [1],
  twice: [2],
  both: [2],
  couple: [2],
  pair: [2],
  double: [2],
  dual: [2],
  either: [2],
  neither: [2],
  secondary: [2],
  triple: [3],
  quarterly: [3],
  quarter: [4, 25],
  fortnight: [2, 14, 15],
  dozen: [12],
  half: [5, 50],
};
const MULTIPLES: Readonly<Record<string, number>> = {
  hundred: 100,
  thousand: 1000,
};
const monthOf = (word: string): number =>
  MONTHS.findIndex(
    (name) => name === word || (word.length === 3 && name.startsWith(word)),
  ) + 1;

/** The figures that the number words of an English text can be written as. */
function wordFigures(text: string): Set<string> {
  const figures = new Set<string>();
  let last = 0;
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    const unit = UNITS.indexOf(word) + 1;
    const ten = TENS.indexOf(word);
    const multiple = MULTIPLES[word] ?? 0;
    const value = unit || (ten < 0 ? 0 : (ten + 2) * 10);
    // "Twenty four", "two hundred", "a hundred and five".
    if (multiple > 0) last = (last || 1) * multiple;
    else if (value > 0) {
      const joins = last >= 20 && value < (last % 100 === 0 ? 100 : 10);
      figures.add(String(value));
      last = joins ? last + value : value;
    } else if (word !== "and") last = 0;
    if (last > 0) figures.add(String(last));
    const month = monthOf(word);
    if (month > 0) figures.add(String(month));
    const ordinal = ORDINALS.indexOf(word) + 1;
    if (ordinal > 0) figures.add(String(ordinal));
    for (const other of OTHERS[word] ?? []) figures.add(String(other));
  }
  // "9am to 5pm" is "de 9h à 17h" or "09:00 a 17:00".
  for (const hour of clockHours(text))
    for (const way of [hour, "0"]) figures.add(way);
  return figures;
}

const clockHours = (text: string): string[] =>
  [...text.matchAll(/\b(\d{1,2})(?:[:.]\d{2})? ?([ap])m\b/gi)].flatMap(
    ([, hour = "", half = ""]) => [
      String(Number(hour)),
      String((Number(hour) % 12) + (half.toLowerCase() === "p" ? 12 : 0)),
    ],
  );

/**
 * Two to twelve in each language, then third and fourth. Forms of one number
 * are joined by "/". A "?" marks a word that also means something else ("neuf"
 * is new, "sei" is you are): it can stand for a figure of the English text, and
 * is no proof of a new one.
 */
const WORDS: Readonly<Record<string, string>> = {
  fr: "deux trois quatre cinq six sept huit neuf? dix onze douze | troisième/troisièmes quatrième",
  es: "dos tres cuatro cinco seis siete ocho nueve diez once doce | tercer/tercera/tercero/terceros? cuarta?/cuarto?",
  de: "zwei drei vier fünf sechs sieben acht? neun zehn elf zwölf | dritte/dritten/dritter/drittes vierte/vierten/vierter/viertes",
  it: "due tre quattro cinque sei? sette otto nove dieci undici dodici | terzo/terza quarta?/quarto?",
  pt: "dois/duas três/tres quatro cinco seis sete oito nove dez onze doze | terceiro/terceira/terceiros? quarta?/quarto?",
  nl: "twee drie vier vijf zes zeven acht? negen tien elf twaalf | derde vierde",
  pl: "dwa/dwie/dwóch/dwóm/dwoma/dwu trzy/trzech/trzem/trzema cztery/czterech/czterem/czterema pięć/pięciu sześć/sześciu siedem/siedmiu osiem/ośmiu dziewięć/dziewięciu dziesięć/dziesięciu jedenaście/jedenastu dwanaście/dwunastu | trzeci/trzecia/trzecie/trzeciego czwarty/czwarta/czwarte",
  ar: "اثنان/اثنين/اثنتان/اثنتين/يومين/يومان/ساعتين/ساعتان/أسبوعين/أسبوعان/شهرين/شهران ثلاثة/ثلاث أربعة/أربع خمسة/خمس ستة/ست سبعة/سبع ثمانية/ثماني/ثمان تسعة/تسع عشرة?/عشر? _ _ | الثالث?/الثالثة? الرابع?/الرابعة?",
};

interface Word {
  value: number;
  sure: boolean;
}
const lexicons = new Map<string, Map<string, Word>>();

function lexicon(language: string): Map<string, Word> {
  const known = lexicons.get(language);
  if (known) return known;
  const words = new Map<string, Word>();
  const [cardinals = "", ordinals = ""] = (WORDS[language] ?? "").split(" | ");
  const read = (list: string, from: number) =>
    list.split(" ").forEach((forms, index) => {
      for (const form of forms.split("/")) {
        const word = form.replace("?", "");
        if (word && word !== "_")
          words.set(word, { value: from + index, sure: word === form });
      }
    });
  read(cardinals, 2);
  read(ordinals, 3);
  lexicons.set(language, words);
  return words;
}

const HAN_DIGITS = "一二三四五六七八九";
/** "三天", "十二小时", "二つ". A bare 三 or 十分 ("enough") is no figure. */
const HAN_FIGURE =
  /([二两三四五六七八九十][一二三四五六七八九十]{0,2})(?=(?:个|個|種|种|天|日|周|週|小时|时间|時間|月|年|项|項|家|つ|人|名|回|份|本|歳|岁|工作日|营业日|営業日|か月|ヶ月))/gu;
function hanValue(figure: string): number {
  const digit = (sign: string | undefined) =>
    sign === "两" ? 2 : HAN_DIGITS.indexOf(sign ?? "") + 1;
  const [tens, units] = figure.split("十");
  return units === undefined
    ? digit(figure)
    : (tens ? digit(tens) : 1) * 10 + digit(units);
}

/** The number words of a translation. */
function wordsIn(text: string, language: string): Word[] {
  const main = language.slice(0, 2);
  if (main === "zh" || main === "ja")
    return [...text.matchAll(HAN_FIGURE)].map(([, figure = ""]) => ({
      value: hanValue(figure),
      sure: figure.length < 2 || figure.includes("十"),
    }));
  const words = lexicon(main);
  return (text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []).flatMap((word) => {
    const found =
      words.get(word) ??
      // Arabic writes "and", "with" and "the" onto the word.
      (main === "ar"
        ? words.get(word.replace(/^[وفبلك]?(?:ال)?/u, ""))
        : undefined);
    return found ? [found] : [];
  });
}

/** One unit in every language of the site. Word ends are checked by the caller. */
const UNIT_FORMS: Readonly<Record<string, string>> = {
  minute: "minutes?|mins?|minutos?|minuten|minut[oiyę]?|دقيقة|دقائق|分钟|分間",
  hour: "hours?|hrs?|heures?|horas?|stunden?|or[ea]|uur|uren|godzin\\p{L}*|ساعة|ساعات|小时|個小時|时间|時間|h",
  day: "days?|jours?|días?|dias?|tage?n?|arbeitstage?n?|werktage?n?|giorn[oi]|dag(?:en)?|werkdag(?:en)?|dni|dnia|dzień|يوم|يومًا|يوما|أيام|天|个工作日|個工作日|工作日|営業日|日",
  week: "weeks?|semaines?|semanas?|wochen?|settiman[ae]|week|weken|tygodni\\p{L}*|tydzień|أسبوع|أسابيع|周|个星期|週間",
  month:
    "months?|mois|mes(?:es)?|monate?n?|mes[ei]|maand(?:en)?|miesi\\p{L}+|شهر|أشهر|个月|個月|か月|ヶ月|カ月",
  year: "years?|ans?|années?|años?|jahre?n?|ann[oi]|anos?|jaar|jaren|lata?|سنة|سنوات|年|岁|歳",
  mile: "miles?|millas?|miglia|milhas?|meilen?|mijl|mil|英里|マイル",
  km: "km|kilom\\p{L}+|公里|千米|キロ",
  mg: "mg",
  g: "g",
  kg: "kg",
  ml: "ml",
  mcg: "mcg|µg|μg|ug",
  ng: "ng",
};
const UNIT_NAMES = Object.keys(UNIT_FORMS);
const IS_UNIT: Readonly<Record<string, RegExp>> = Object.fromEntries(
  UNIT_NAMES.map((name) => [
    name,
    new RegExp(`^(?:${UNIT_FORMS[name]})$`, "iu"),
  ]),
);
const AFTER_FIGURE = new RegExp(
  `^[\\s\\u00a0-]{0,2}(?:${UNIT_NAMES.map((name) => `(${UNIT_FORMS[name]})`).join("|")})(?![\\p{Script=Latin}\\p{M}\\p{Script=Arabic}])`,
  "iu",
);

/** Each figure of a translation with the unit that stands right after it. */
function unitsBeside(text: string, language: string): string[] {
  const main = language.slice(0, 2);
  const places: { value: string; end: number }[] = [
    ...[...text.replace(DATE, "$1/$2/$3").matchAll(NUMBER)].map((found) => ({
      value: plain(found[0]),
      end: found.index + found[0].length,
    })),
    ...(main === "zh" || main === "ja"
      ? [...text.matchAll(HAN_FIGURE)].map((found) => ({
          value: String(hanValue(found[1] ?? "")),
          end: found.index + found[0].length,
        }))
      : [...text.matchAll(/[\p{L}\p{M}]+/gu)].flatMap((found) => {
          const word = lexicon(main).get(found[0].toLowerCase());
          return word
            ? [
                {
                  value: String(word.value),
                  end: found.index + found[0].length,
                },
              ]
            : [];
        })),
  ];
  return places.flatMap(({ value, end }) => {
    const found = AFTER_FIGURE.exec(text.slice(end, end + 24));
    const unit = found ? UNIT_NAMES[found.slice(1).findIndex(Boolean)] : null;
    // "2027年3月5日" is a date.
    const inDate =
      (unit === "year" && Number(value) > 120) ||
      (unit === "day" && /月\s*\d{1,2}$/u.test(text.slice(0, end)));
    return unit && !inDate ? [`${value} ${unit}`] : [];
  });
}

/** Each unit of an English text with every figure just before it. */
function unitsOf(text: string): Set<string> {
  const pairs = new Set<string>();
  const tokens =
    text.toLowerCase().match(/\d(?:[.,]?\d)*|[a-zµμ]+|[.;:!?]/g) ?? [];
  tokens.forEach((token, at) => {
    const unit = UNIT_NAMES.find((name) => IS_UNIT[name]?.test(token));
    if (!unit) return;
    // "3 to 5 working days": two words may stand between, then only a range.
    let between = 0;
    let found = false;
    for (const near of tokens.slice(Math.max(0, at - 7), at).reverse()) {
      const figures = /^\d/.test(near)
        ? [plain(near)]
        : near === "a" || near === "an" || near === "per"
          ? ["1"]
          : [...wordFigures(near)];
      for (const figure of figures) pairs.add(`${figure} ${unit}`);
      if (figures.length > 0) found = true;
      else if (/^[.;:!?]$/.test(near)) break;
      else if (found ? !/^(?:to|or|and)$/.test(near) : ++between > 2) break;
    }
  });
  if (/\bfortnight/i.test(text))
    for (const pair of ["2 week", "14 day", "15 day"]) pairs.add(pair);
  if (/\b24\/7\b/.test(text))
    for (const pair of ["24 hour", "7 day"]) pairs.add(pair);
  for (const hour of clockHours(text)) pairs.add(`${hour} hour`);
  return pairs;
}

/** "Over 50" is "mais de 50 anos": a figure with no unit can be an age. */
const isAnAge = (pair: string, units: ReadonlySet<string>): boolean => {
  const [figure, unit] = pair.split(" ");
  return (
    unit === "year" && ![...units].some((own) => own.startsWith(`${figure} `))
  );
};

/** "29 December 2026", "December 29, 2026" and "29/12/2026" as one form. */
const datesIn = (text: string): string[] => [
  ...[...text.matchAll(DATE)].map(
    ([, day, month, year]) => `${Number(day)}/${Number(month)}/${year}`,
  ),
  ...[
    ...text
      .toLowerCase()
      .matchAll(/\b(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9}),? (\d{4})\b/g),
  ].map(([, day, month, year]) => `${day}/${monthOf(month ?? "")}/${year}`),
  ...[
    ...text
      .toLowerCase()
      .matchAll(/\b([a-z]{3,9}) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/g),
  ].map(([, month, day, year]) => `${day}/${monthOf(month ?? "")}/${year}`),
];

/** "2 to 5 days" cannot come back as "5 to 2". */
function keepsRanges(source: string, text: string): boolean {
  return [
    ...source.matchAll(/\b(\d{1,4}) ?(?:to|-|\u2013|\u2014) ?(\d{1,4})\b/g),
  ].every(([, from = "", to = ""]) => {
    const inOrder = (a: string, b: string) =>
      new RegExp(
        `(?<!\\d)${a}\\s?(?:[^\\s\\d]{1,4}\\s?)?${b}(?!\\d)`,
        "u",
      ).test(text);
    return from === to || inOrder(from, to) || !inOrder(to, from);
  });
}

const SENTENCE_END = /[.!?](?:\s+|$)|[。！？؟]\s*/u;
const sentencesOf = (text: string) =>
  text.split(SENTENCE_END).filter((part) => part.trim() !== "");

/** A sentence of a translation holds no figure of another sentence. */
function keepsPlaces(source: string, text: string): boolean {
  const [before, after] = [sentencesOf(source), sentencesOf(text)];
  if (before.length < 2 || before.length !== after.length) return true;
  return before.every((sentence, index) => {
    const own = new Set([...numbersIn(sentence), ...wordFigures(sentence)]);
    return numbersIn(after[index] ?? "").every((figure) => own.has(figure));
  });
}

/** A dash that reached the page as "\\u2014" is no figure. */
const withoutEscapes = (text: string) => text.replace(/\\u[0-9a-f]{4}/gi, " ");

/**
 * True when a translation keeps every figure of the English text and adds none:
 * in digits or words, with its unit, in its sentence, its range and its date.
 */
export function keepsFigures(
  english: string,
  translation: string,
  language: string,
): boolean {
  const source = withoutEscapes(english);
  const text = westernDigits(withoutEscapes(translation));
  const figures = numbersIn(text);
  const words = wordsIn(text, language);
  const before = new Set([...numbersIn(source), ...wordFigures(source)]);
  const after = new Set([
    ...figures,
    ...words.map(({ value }) => String(value)),
  ]);
  const clock = new Set(clockHours(source));
  const units = unitsOf(source);
  const dates = new Set(datesIn(source));
  return (
    figures.every((figure) => before.has(figure)) &&
    words.every(({ value, sure }) => !sure || before.has(String(value))) &&
    numbersIn(source).every(
      (figure) =>
        after.has(figure) ||
        figure === "1" ||
        figure === "0" ||
        clock.has(figure),
    ) &&
    pricesIn(source).every((price) => after.has(price)) &&
    pricesIn(text).every((price) => before.has(price)) &&
    unitsBeside(text, language).every(
      (pair) => units.has(pair) || isAnAge(pair, units),
    ) &&
    datesIn(text).every((date) => dates.has(date)) &&
    keepsRanges(source, text) &&
    keepsPlaces(source, text)
  );
}
