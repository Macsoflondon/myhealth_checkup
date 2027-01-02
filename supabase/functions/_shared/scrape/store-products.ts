// Reads one product of a provider's Shopify store feed: whether it is a test
// we list, its price and options, and what the feed states about it. For
// Goodbody Clinic and London Health Company the feed carries the whole product
// page; Medichecks states its facts in tags; Clinilabs states very little.
//
// Nothing is guessed. What a page does not state stays null, and the listing
// then says so.
import type { BiomarkerNames } from "./biomarker-names.ts";
import { clinicianReview } from "./clinician-review.ts";
import {
  bloodSampleType,
  type CollectionRoutes,
  type FeeColumns,
  ownDrawFee,
  round2,
} from "./collection-routes.ts";
import { descriptionFromHtml } from "./description.ts";
import { htmlToText } from "./html.ts";
import { notATestTitle, sectionKey } from "./listing-rules.ts";
import type { ShopSection } from "./listing-row.ts";
import { medichecksPageReview } from "./medichecks-page.ts";
import { clinilabsPageTime, londonHealthPageTime } from "./page-result-time.ts";
import { parseLondonHealthMarkers } from "./london-health-markers.ts";
import {
  clinilabsSingleMarker,
  foodsCounted,
  goodbodyFact,
  goodbodyPublished,
  type MeasurementType,
} from "./provider-markers.ts";
import {
  resultTimeFromFact,
  resultTimeFromPage,
  statedTime,
  timeWords,
} from "./result-time.ts";
import type { PublishedMarkers } from "./review-items.ts";

export interface StoreVariant {
  title?: string | null;
  option1?: string | null;
  price: string;
  /** Shopify's "was" price for this option, when the shop sets one. */
  compare_at_price?: string | number | null;
  available?: boolean;
}

export interface StoreProduct {
  title: string;
  handle: string;
  product_type?: string | null;
  tags?: readonly string[] | string | null;
  body_html?: string | null;
  variants?: readonly StoreVariant[] | null;
  images?: ReadonlyArray<{ src?: string | null }> | null;
}

/** What the store says about one test. */
export interface StoreTest {
  title: string;
  handle: string;
  url: string;
  /** The lowest price of its options, or null when none is priced. */
  price: number | null;
  /**
   * The compare-at price of the cheapest option, when the feed holds one
   * above its price. Null when it holds none.
   */
  wasPrice: number | null;
  /** True when any option can be bought, null when the feed does not say. */
  inStock: boolean | null;
  routes: CollectionRoutes;
  /** Null when the provider's fee rules say it all. */
  fee: FeeColumns | null;
  sample: string | null;
  /** Null when the source states none, absent when it does not hold it. */
  turnaround?: string | null;
  description: string | null;
  markers: PublishedMarkers;
  measures: MeasurementType;
  /** The number of foods it states, which is no number of biomarkers. */
  foodCount?: number | null;
  /** What the source says about a clinician reviewing the results. */
  reviewed: boolean | null;
  /** The shop sections the provider files the test under. */
  sections: ShopSection[];
  imageUrl: string | null;
  /** Columns only this store writes. */
  extra?: () => Record<string, unknown>;
}

export interface StoreRules {
  domain: string;
  /** The feed carries the whole page, so a list it lacks is not published. */
  pageInFeed: boolean;
  /** What holds for every test this provider sells, for a new listing. */
  newListingDefaults?: Record<string, unknown>;
  /** True when a test lacks what the feed normally states about each one. */
  lacksDetails?(product: StoreProduct): boolean;
  /**
   * The result time a product's own page states, for a shop whose feed leaves
   * it out. The sync then reads each page at most once a day.
   */
  pageResultTime?(html: string): string | null;
  /**
   * The page is read only for a product whose feed text states no time. Without
   * this it is read for every product, and its time beats the feed's.
   */
  pageOnlyWhenFeedSilent?: true;
  /**
   * What a product's own page says about a doctor reviewing the results, for a
   * shop whose feed leaves it out: undefined when the page is not in a shape we
   * know. The page's answer beats the feed's, and stays until it is read again.
   */
  pageReview?(html: string): boolean | null | undefined;
  /** What the product is when it is not a test we list, or null. */
  notATest(product: StoreProduct): string | null;
  /** `storedCount` is the biomarker count we hold, when we hold one. */
  read(
    product: StoreProduct,
    names: BiomarkerNames | null,
    storedCount?: number | null,
  ): StoreTest;
}

const plain = (html: string | null | undefined): string =>
  html ? htmlToText(html) : "";
const optionName = (variant: StoreVariant): string =>
  (variant.option1 ?? variant.title ?? "").trim();
const priceOf = (variant: StoreVariant): number => Number(variant.price);
const isPriced = (variant: StoreVariant): boolean =>
  Number.isFinite(priceOf(variant)) && priceOf(variant) > 0;

/**
 * The was price beside the price we show: the compare-at price of the
 * cheapest option. Where several options share that price, the lowest
 * compare-at above it, so the saving shown is never the larger one.
 */
function comparePrice(
  variants: readonly StoreVariant[],
  price: number | null,
): number | null {
  if (price === null) return null;
  const stated = variants
    .filter((variant) => isPriced(variant) && priceOf(variant) - price < 0.005)
    .map((variant) => variant.compare_at_price)
    .filter((value) => value !== null && value !== undefined && value !== "")
    .map(Number)
    .filter((value) => Number.isFinite(value) && value - price >= 0.005);
  return stated.length > 0 ? Math.min(...stated) : null;
}

function common(product: StoreProduct, domain: string) {
  const variants = product.variants ?? [];
  const prices = variants.filter(isPriced).map(priceOf);
  const stated = variants.filter(
    (variant) => typeof variant.available === "boolean",
  );
  const text = plain(product.body_html);
  const price = prices.length > 0 ? Math.min(...prices) : null;
  return {
    text,
    title: product.title.replace(/\s+/g, " ").trim(),
    handle: product.handle,
    url: `${domain}/products/${product.handle}`,
    price,
    wasPrice: comparePrice(variants, price),
    inStock:
      stated.length > 0
        ? stated.some((variant) => variant.available === true)
        : null,
    description: descriptionFromHtml(product.body_html),
    reviewed: clinicianReview(text),
    imageUrl: (product.images ?? [])[0]?.src ?? null,
  };
}

/** "General Health Blood Tests" is the section "general-health". */
const sectionsNamed = (labels: readonly string[]): ShopSection[] =>
  labels
    .map((label) => ({
      key: sectionKey(label.replace(/\s+(?:blood\s+)?tests$/i, "")),
      label,
    }))
    .filter(({ key }) => key !== "");

const tagList = (tags: StoreProduct["tags"]): string[] =>
  (typeof tags === "string" ? tags.split(",") : [...(tags ?? [])])
    .map((tag) => tag.trim())
    .filter(Boolean);

// ---------------------------------------------------------------------------
// Goodbody Clinic: each option is a way to take the sample, with its own price.
// ---------------------------------------------------------------------------

const GOODBODY = "https://goodbodyclinic.com";
const GOODBODY_OPTIONS: ReadonlyArray<[RegExp, keyof CollectionRoutes]> = [
  [/finger-?prick kit|collect (?:\w+ )?sample at home|\bhome swab\b/i, "kit"],
  [/organise my own/i, "own"],
  [/\bin-clinic\b/i, "clinic"],
  [/\bnurse visit\b/i, "nurse"],
];
/** Tags that name a service, not a section of the shop. */
const GOODBODY_SERVICE_TAGS =
  /^(?:all home tests|all in clinic tests|venous draw blood tests)$/i;

const goodbodyRoute = (
  variant: StoreVariant,
): keyof CollectionRoutes | undefined =>
  GOODBODY_OPTIONS.find(([pattern]) => pattern.test(optionName(variant)))?.[1];

/** The sample a home kit takes when its option does not say finger-prick. */
function goodbodyKitSample(text: string): string | null {
  if (/\bstool sample\b/i.test(text)) return "Stool";
  if (/\bsperm\b|\bsemen\b/i.test(text)) return "Semen";
  if (/\bcheek swab\b/i.test(text)) return "Cheek swab";
  if (/\bvaginal (?:swab|sample)\b/i.test(text)) return "Vaginal swab";
  return null;
}

const goodbody: StoreRules = {
  domain: GOODBODY,
  pageInFeed: true,
  notATest(product) {
    const named = notATestTitle(product.title);
    if (named) return named;
    const variants = product.variants ?? [];
    const other = variants.find((variant) => !goodbodyRoute(variant));
    if (variants.length === 0 || other)
      return `sold as "${other ? optionName(other).slice(0, 60) : "nothing"}", not as a sample you give`;
    return null;
  },
  read(product, names, storedCount = null) {
    const { text, ...shared } = common(product, GOODBODY);
    const body = product.body_html ?? "";
    const routes: CollectionRoutes = {};
    let fingerPrick = false;
    for (const variant of product.variants ?? []) {
      const route = goodbodyRoute(variant);
      if (!route || !isPriced(variant) || shared.price === null) continue;
      const extra = round2(priceOf(variant) - shared.price);
      routes[route] = Math.min(routes[route] ?? extra, extra);
      if (route === "kit" && /finger-?prick/i.test(optionName(variant)))
        fingerPrick = true;
    }
    // One option we do not know (Goodbody renamed it) leaves the picture
    // incomplete: the others alone would say that route is no longer sold.
    // Nothing is stated then, so the stored columns stay, and notATest() has
    // the run ask a person to look.
    const unknown = (product.variants ?? []).some(
      (variant) => isPriced(variant) && !goodbodyRoute(variant),
    );
    if (unknown) {
      for (const route of Object.keys(routes) as Array<keyof CollectionRoutes>)
        delete routes[route];
      fingerPrick = false;
    }
    const { markers, measures, foodCount } = goodbodyPublished(
      body,
      storedCount,
      names,
    );
    return {
      ...shared,
      routes,
      fee: unknown ? null : ownDrawFee(routes),
      sample:
        routes.kit === undefined || fingerPrick
          ? bloodSampleType(routes)
          : goodbodyKitSample(text),
      turnaround:
        resultTimeFromFact(goodbodyFact(body, /^results?$/i)) ??
        resultTimeFromPage(text),
      markers,
      measures,
      foodCount: foodCount ?? null,
      sections: sectionsNamed(
        tagList(product.tags).filter(
          (tag) => /\btests$/i.test(tag) && !GOODBODY_SERVICE_TAGS.test(tag),
        ),
      ),
    };
  },
};

// ---------------------------------------------------------------------------
// London Health Company: kits you use at home. Options are panel sizes.
// ---------------------------------------------------------------------------

const LONDON_HEALTH = "https://londonhealthcompany.co.uk";
const LONDON_HEALTH_TEST_TYPE = "blood testing kit";

const londonHealth: StoreRules = {
  domain: LONDON_HEALTH,
  pageInFeed: true,
  pageResultTime: londonHealthPageTime,
  notATest(product) {
    const named = notATestTitle(product.title);
    if (named) return named;
    const type = (product.product_type ?? "").trim();
    if (type.toLowerCase() !== LONDON_HEALTH_TEST_TYPE)
      return `product type "${type || "not stated"}", not a blood testing kit`;
    return /\badd-on test to an existing\b/i.test(plain(product.body_html))
      ? "an add-on to another test"
      : null;
  },
  read(product, names) {
    const { text, ...shared } = common(product, LONDON_HEALTH);
    // Only its food test counts foods.
    const foods = /\bfood\b/i.test(shared.title) ? foodsCounted(text) : null;
    return {
      ...shared,
      routes: { kit: 0 },
      // Its rule says the price includes the kit.
      fee: null,
      sample: /\bfinger[- ]?prick\b|\blancets?\b/i.test(text)
        ? "Finger-prick"
        : null,
      turnaround: resultTimeFromPage(text),
      markers: parseLondonHealthMarkers(product, names),
      measures: foods?.measures ?? "biomarkers",
      foodCount: foods?.count ?? null,
      sections: sectionsNamed([(product.product_type ?? "").trim()]),
    };
  },
};

// ---------------------------------------------------------------------------
// Medichecks: one price a test. Tags state how the sample is taken, how many
// biomarkers there are and how long results take.
// ---------------------------------------------------------------------------

const MEDICHECKS = "https://www.medichecks.com";
/** Medichecks charges these for a draw it arranges (checked 29/12/2026). */
const MEDICHECKS_CLINIC_FEE = 35;
const MEDICHECKS_NURSE_FEE = 59;
const MEDICHECKS_SAMPLES: ReadonlyArray<[string, string]> = [
  ["info_sample_blood", "Blood"],
  ["info_sample_urine", "Urine"],
  ["info_sample_stool", "Stool"],
  ["info_sample_saliva", "Saliva"],
  ["info_sample_swab", "Swab"],
];

/**
 * How the sample is given, from the product's own tags: the sample tag names
 * anything but blood, and for blood the collection methods say whether it is a
 * finger-prick kit ("blood_delivery"), a draw, or either. "Blood" alone is
 * kept only when no method is tagged.
 */
function medichecksSample(
  tags: readonly string[],
  routes: CollectionRoutes,
): string | null {
  const tagged =
    MEDICHECKS_SAMPLES.find(([tag]) =>
      tags.some((candidate) => candidate.includes(tag)),
    )?.[1] ?? null;
  if (tagged && tagged !== "Blood") return tagged;
  const blood = tags.some((tag) => tag.startsWith("collection_method_blood_"));
  return (blood ? bloodSampleType(routes) : null) ?? tagged;
}

const loweredTags = (product: StoreProduct): string[] =>
  tagList(product.tags).map((tag) => tag.toLowerCase());

function medichecksRoutes(tags: readonly string[]): CollectionRoutes {
  const routes: CollectionRoutes = {};
  // "saliva" is the tag on both kits that take no blood, saliva and stool.
  if (
    tags.includes("collection_method_blood_delivery") ||
    tags.includes("collection_method_saliva")
  )
    routes.kit = 0;
  if (tags.includes("collection_method_blood_pro")) routes.own = 0;
  if (tags.includes("collection_method_blood_in-store"))
    routes.clinic = MEDICHECKS_CLINIC_FEE;
  if (tags.includes("collection_method_blood_nurse-visit"))
    routes.nurse = MEDICHECKS_NURSE_FEE;
  return routes;
}

const medichecks: StoreRules = {
  domain: MEDICHECKS,
  pageInFeed: false,
  pageReview: medichecksPageReview,
  notATest(product) {
    const type = (product.product_type ?? "").trim();
    return type.toLowerCase() === "tests"
      ? notATestTitle(product.title)
      : `product type "${type || "not stated"}", not a test`;
  },
  lacksDetails: (product) =>
    Object.keys(medichecksRoutes(loweredTags(product))).length === 0,
  read(product) {
    const { text: _text, ...shared } = common(product, MEDICHECKS);
    const tags = loweredTags(product);
    const numberAfter = (prefix: string): number | null => {
      const tag = tags.find((candidate) => candidate.startsWith(prefix));
      const value = Number.parseInt(tag?.slice(prefix.length) ?? "", 10);
      return Number.isFinite(value) && value > 0 ? value : null;
    };
    const count = numberAfter("info_biomarkers_");
    const days = numberAfter("info_results_");
    const routes = medichecksRoutes(tags);
    const free = routes.kit !== undefined || routes.own !== undefined;
    // What every buyer pays on top: only where a clinic is the one route.
    const charge = free
      ? 0
      : Math.min(routes.clinic ?? Infinity, routes.nurse ?? Infinity);
    return {
      ...shared,
      routes,
      // Its rules say an own draw is free wherever a nurse visit is sold.
      fee: null,
      sample: medichecksSample(tags, routes),
      turnaround:
        days === null ? null : `Results in ${days} working days (estimated)`,
      markers: {
        list: null,
        count,
        reason:
          count === null
            ? "the feed states no number of biomarkers"
            : "the feed states a number only",
      },
      measures: "biomarkers",
      sections: sectionsNamed([(product.product_type ?? "").trim()]),
      extra: () => ({
        // Tags that name no route prove nothing, so nothing is written.
        ...(Number.isFinite(charge)
          ? { phlebotomy_included: free, collection_fee: charge }
          : {}),
      }),
    };
  },
};

// ---------------------------------------------------------------------------
// Clinilabs: blood drawn at its clinic, for a fee the feed does not attach to
// a test. The fee is a provider rule in the database.
// ---------------------------------------------------------------------------

const CLINILABS = "https://www.clinilabs.co.uk";
const CLINILABS_SAMPLES: ReadonlyArray<[RegExp, string]> = [
  [/\burin(?:e|ary)\b/i, "Urine"],
  [/\bstool\b|\bfa?ec(?:es|al)\b/i, "Stool"],
  [/\bsaliva(?:ry)?\b/i, "Saliva"],
  [/\bswabs?\b/i, "Swab"],
];

/**
 * The sample a title names when it is not blood. Its blood-draw fee never
 * applies to one, and the feed says it nowhere else. A title that names blood
 * beside it ("Blood and urine") still needs the draw, so it says nothing here.
 */
function clinilabsSample(title: string): string | null {
  if (/\bblood\s*(?:and|&|\+)|(?:and|&|\+)\s*blood\b/i.test(title)) return null;
  const named = CLINILABS_SAMPLES.filter(([pattern]) => pattern.test(title));
  return named.length === 1 ? (named[0]?.[1] ?? null) : null;
}

/**
 * The result time the product's text states, in the words of the shop's own
 * badge ("Same Day", "5 Days"), or undefined: the badge itself is on the page
 * only, and clinilabsPageTime reads it there. "Book a same-day slot" is an appointment and says nothing of results.
 */
function clinilabsResultTime(text: string): string | undefined {
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (
      /\bsame[- ]day results?\b|\breport(?:ed)? the same day\b|\bresults? (?:the )?same day\b/i.test(
        sentence,
      )
    )
      return "Same Day";
    const said =
      /\bresults? (?:are )?(?:usually |typically )?(?:ready |available )?(?:in|within) (?:about )?(\d[^.,;]*)/i.exec(
        sentence,
      )?.[1];
    // The time has to follow at once: "results in 3 panels within 2 days" is not it.
    const time = /^\d+\s*(?:(?:to|[-\u2013])\s*\d+\s*)?[a-z]/i.test(said ?? "")
      ? statedTime(said)
      : null;
    if (time && said?.startsWith(String(time.low)))
      return timeWords(time).replace(/\b[a-z]/g, (letter) =>
        letter.toUpperCase(),
      );
  }
  return undefined;
}

const clinilabs: StoreRules = {
  domain: CLINILABS,
  pageInFeed: false,
  pageResultTime: clinilabsPageTime,
  pageOnlyWhenFeedSilent: true,
  newListingDefaults: {
    home_kit_available: false,
    clinic_visit_available: true,
    home_phlebotomy_option: false,
  },
  notATest(product) {
    const named = notATestTitle(product.title);
    if (named) return named;
    const type = (product.product_type ?? "").trim();
    if (
      /^(?:gift ?card|service)$/i.test(type) ||
      loweredTags(product).includes("giftcard") ||
      /\bphlebotomy\b|\bvenous draw\b/i.test(product.title)
    )
      return `product type "${type || "not stated"}", not a test`;
    return null;
  },
  read(product, names, storedCount = null) {
    const { text, ...shared } = common(product, CLINILABS);
    const turnaround = clinilabsResultTime(text);
    // Clinilabs also calls a few panels "Single Marker". Where we hold more
    // than one marker, its title counts as the marker only when it names one.
    const title = clinilabsSingleMarker(product);
    const single =
      title && ((storedCount ?? 0) <= 1 || names?.resolve(title))
        ? title
        : null;
    return {
      ...shared,
      routes: {},
      fee: null,
      sample: clinilabsSample(shared.title),
      ...(turnaround ? { turnaround } : {}),
      markers: single
        ? { list: [single], count: 1, reason: "", fromTitle: true }
        : {
            list: null,
            count: null,
            reason: "the feed does not itemise what is measured",
          },
      measures: "biomarkers",
      sections: sectionsNamed([(product.product_type ?? "").trim()]),
    };
  },
};

export const STORES: Readonly<Record<string, StoreRules>> = {
  "goodbody-clinic": goodbody,
  "london-health-company": londonHealth,
  medichecks,
  clinilabs,
};
