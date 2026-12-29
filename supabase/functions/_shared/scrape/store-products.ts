// Reads one product of the Goodbody Clinic or London Health Company store
// feed: whether it is a test we list, its price and options, and what its
// description states. The description in the feed is the same text as the
// product page.
//
// Nothing is guessed. What a page does not state stays null, and the listing
// then says so.
import type { BiomarkerNames } from "./biomarker-names.ts";
import {
  bloodSampleType,
  type CollectionRoutes,
  round2,
} from "./collection-routes.ts";
import { htmlToText } from "./html.ts";
import { notATestTitle, sectionKey } from "./listing-rules.ts";
import type { ShopSection } from "./listing-row.ts";
import { parseLondonHealthMarkers } from "./london-health-markers.ts";
import {
  goodbodyFact,
  goodbodyPublished,
  type MeasurementType,
} from "./provider-markers.ts";
import { resultTimeFromFact, resultTimeFromPage } from "./result-time.ts";
import type { PublishedMarkers } from "./review-items.ts";

export interface StoreVariant {
  title?: string | null;
  option1?: string | null;
  price: string;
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
  /** True when any option can be bought, null when the feed does not say. */
  inStock: boolean | null;
  routes: CollectionRoutes;
  sample: string | null;
  turnaround: string | null;
  description: string | null;
  markers: PublishedMarkers;
  measures: MeasurementType;
  /** True when the page says a clinician reviews the results. */
  reviewed: boolean;
  /** The shop sections the provider files the test under. */
  sections: ShopSection[];
  imageUrl: string | null;
}

export interface StoreRules {
  domain: string;
  /** What the product is when it is not a test we list, or null. */
  notATest(product: StoreProduct): string | null;
  /** `storedCount` is the biomarker count we hold, when we hold one. */
  read(
    product: StoreProduct,
    names: BiomarkerNames | null,
    storedCount?: number | null,
  ): StoreTest;
}

const DESCRIPTION_LENGTH = 4000;
const REVIEWED =
  /\breviewed by (?:a|our) (?:doctor|GP|clinician)\b|\bGP report\b|\bdoctor['’]s report\b|\bclinician consultation, results review\b|\bexplained by a (?:Goodbody )?clinician\b/i;

const plain = (html: string | null | undefined): string =>
  html ? htmlToText(html) : "";
const optionName = (variant: StoreVariant): string =>
  (variant.option1 ?? variant.title ?? "").trim();
const priceOf = (variant: StoreVariant): number => Number(variant.price);
const isPriced = (variant: StoreVariant): boolean =>
  Number.isFinite(priceOf(variant)) && priceOf(variant) > 0;

function common(product: StoreProduct, domain: string) {
  const variants = product.variants ?? [];
  const prices = variants.filter(isPriced).map(priceOf);
  const stated = variants.filter(
    (variant) => typeof variant.available === "boolean",
  );
  const text = plain(product.body_html);
  return {
    text,
    title: product.title.replace(/\s+/g, " ").trim(),
    handle: product.handle,
    url: `${domain}/products/${product.handle}`,
    price: prices.length > 0 ? Math.min(...prices) : null,
    inStock:
      stated.length > 0
        ? stated.some((variant) => variant.available === true)
        : null,
    description: text ? text.slice(0, DESCRIPTION_LENGTH) : null,
    reviewed: REVIEWED.test(text),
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
    const { markers, measures } = goodbodyPublished(body, storedCount, names);
    return {
      ...shared,
      routes,
      sample:
        routes.kit === undefined || fingerPrick
          ? bloodSampleType(routes)
          : goodbodyKitSample(text),
      turnaround:
        resultTimeFromFact(goodbodyFact(body, /^results?$/i)) ??
        resultTimeFromPage(text),
      markers,
      measures,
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
    return {
      ...shared,
      routes: { kit: 0 },
      sample: /\bfinger[- ]?prick\b|\blancets?\b/i.test(text)
        ? "Finger-prick"
        : null,
      turnaround: resultTimeFromPage(text),
      markers: parseLondonHealthMarkers(product, names),
      measures: "biomarkers",
      sections: sectionsNamed([(product.product_type ?? "").trim()]),
    };
  },
};

export const STORES: Readonly<Record<string, StoreRules>> = {
  "goodbody-clinic": goodbody,
  "london-health-company": londonHealth,
};
