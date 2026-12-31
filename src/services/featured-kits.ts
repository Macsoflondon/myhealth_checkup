import { supabase } from "@/integrations/supabase/client";
import {
  otherRoutes,
  priceHeadline,
  routePriceText,
} from "@/lib/collection-routes";
import { measuredLabel } from "@/lib/measured-label";
import { providerDescriptionExcerpt } from "@/lib/provider-description-excerpt";
import { displayTurnaround } from "@/lib/resolve-test-fields";
import { priceRows } from "@/lib/viewPricing";
import { publicCatalogueRead } from "./public-catalogue-memo";

/** What the wheel shows for one kit. Every value is the listed test's own. */
export interface FeaturedKitFacts {
  /** The listed test's id, to ask whether it is sold out. */
  id: string;
  /** "£79.00": the cheapest route. */
  text: string;
  /** The collection route that price buys. */
  label: string;
  /** Every other route in words, e.g. "£109.00 Clinic blood draw". */
  others: string[];
  /** "Results in 3–5 working days", or null when the provider states none. */
  turnaround: string | null;
  /** "51 biomarkers", "18 cancer types", or null when not published. */
  measures: string | null;
  /** The opening sentences of the provider's own description. */
  about: string;
}

const PARTNER = "goodbody-clinic";

/** The last part of a test's page address, without a query or slash. */
export const pageSlug = (url: string | null | undefined): string | null =>
  url?.split(/[?#]/)[0].replace(/\/+$/, "").split("/").pop() || null;

const SLUG = /^[a-z0-9-]+$/;

/**
 * The partner's listed tests for the given page slugs, keyed by slug. A slug
 * with no listed test has no entry, and the wheel then shows no facts for it.
 */
export async function getFeaturedKits(
  slugs: readonly string[],
): Promise<Record<string, FeaturedKitFacts>> {
  const wanted = [...new Set(slugs.filter((slug) => SLUG.test(slug)))].sort();
  if (wanted.length === 0) return {};
  return publicCatalogueRead(`featured-kits:${wanted.join(",")}`, async () => {
    const { data, error } = await supabase
      .from("provider_tests")
      .select(
        "id, url, is_addon, category, description, turnaround_days_text, biomarker_count, biomarkers_list, measurement_type",
      )
      .eq("provider_id", PARTNER)
      .eq("is_active", true)
      // A wider match than the slug itself; the exact test is below.
      .or(wanted.map((slug) => `url.like.*/${slug}*`).join(","));
    if (error) throw error;
    const out: Record<string, FeaturedKitFacts> = {};
    for (const test of await priceRows(data ?? [])) {
      const slug = pageSlug(test.url);
      if (!slug || !wanted.includes(slug)) continue;
      const { text, label } = priceHeadline(test);
      out[slug] = {
        id: test.id,
        text,
        label,
        others: otherRoutes(test).map(
          (offer) => `${routePriceText(offer)} ${offer.label}`,
        ),
        turnaround: displayTurnaround(test.turnaround_days_text),
        measures: measuredLabel(test),
        about: providerDescriptionExcerpt(test.description),
      };
    }
    return out;
  });
}
