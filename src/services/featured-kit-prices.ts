import { supabase } from "@/integrations/supabase/client";
import {
  otherRoutes,
  priceHeadline,
  routePriceText,
} from "@/lib/collection-routes";
import { priceRows } from "@/lib/viewPricing";
import { publicCatalogueRead } from "./public-catalogue-memo";

export interface FeaturedKitPrice {
  /** "£79.00": the cheapest route. */
  text: string;
  /** The collection route that price buys. */
  label: string;
  /** Every other route in words, e.g. "£109.00 Clinic blood draw". */
  others: string[];
}

const PARTNER = "goodbody-clinic";

/** Live prices of the partner's tests, keyed by the last part of the page URL. */
export async function getFeaturedKitPrices(): Promise<
  Record<string, FeaturedKitPrice>
> {
  return publicCatalogueRead("featured-kit-prices", async () => {
    const { data, error } = await supabase
      .from("provider_tests")
      .select("id, url, is_addon")
      .eq("provider_id", PARTNER)
      .eq("is_active", true);
    if (error) throw error;
    const out: Record<string, FeaturedKitPrice> = {};
    for (const test of await priceRows(data ?? [])) {
      const slug = test.url
        ?.split(/[?#]/)[0]
        .replace(/\/+$/, "")
        .split("/")
        .pop();
      if (!slug) continue;
      const { text, label } = priceHeadline(test);
      out[slug] = {
        text,
        label,
        others: otherRoutes(test).map(
          (offer) => `${routePriceText(offer)} ${offer.label}`,
        ),
      };
    }
    return out;
  });
}
