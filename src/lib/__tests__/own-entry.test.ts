import { expect, it } from "vitest";
import {
  categoryMenuIconFor,
  resolveCategoryMenuName,
} from "@/components/header/menuIcons";
import { findSubcategory } from "@/config/subcategoryMap";
import {
  categoryListingFilter,
  getNameFilterForSlug,
} from "@/constants/categories";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import {
  getProviderDetails,
  getProviderLogo,
  getProviderLogoSrcSet,
  getProviderName,
  getProviderWebsite,
} from "@/constants/providers";
import { getCategoryContent } from "@/data/categoryContent";
import { getComparePanel } from "@/lib/comparePanels";
import { displayLabel } from "@/lib/display-label";
import { getProviderProfileRoute } from "@/utils/providerRoutes";

// "/tests/constructor" moved visitors to "/tests/undefined", and
// "/compare?category=constructor" said that the tests could not be read.
it.each(["constructor", "valueOf", "toString", "__proto__"])(
  "an address that says %s names no category, panel or provider",
  (word) => {
    expect(getCategoryContent(word)).toBeNull();
    expect(findSubcategory(word, "x")).toBeNull();
    expect(getNameFilterForSlug(word)).toBeUndefined();
    expect(categoryListingFilter(word)).toBeNull();
    expect(getComparePanel(word)).toBeNull();
    expect(getProviderConfig(word)).toBeUndefined();
    expect(getProviderDetails(word)).toBeNull();
    expect(getProviderName(word)).toBe(word);
    expect(getProviderWebsite(word)).toBe("");
    expect(getProviderLogo(word)).toBe("/placeholder.svg");
    expect(getProviderLogoSrcSet(word)).toEqual({ src: "/placeholder.svg" });
    expect(getProviderProfileRoute(word)).toBe(
      `/provider/${word.toLowerCase()}`,
    );
    expect(resolveCategoryMenuName(word)).toBeNull();
    expect(categoryMenuIconFor(word).color).toBe("#22c0d4");
    expect(displayLabel(word)).toBe(word);
  },
);
