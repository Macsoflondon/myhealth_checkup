import { describe, expect, it } from "vitest";
import { getAllProviders, getProviderName } from "@/constants/providers";
import { getBranding } from "@/data/providerBranding";

describe("provider colours", () => {
  it.each(getAllProviders().map((p) => [p.id, p.name]))(
    "%s has its own colours, by id and by every name the site gives it",
    (id, name) => {
      const brand = getBranding(id);
      expect(brand).not.toBeNull();
      expect(getBranding(name)).toBe(brand);
      expect(getBranding(getProviderName(id))).toBe(brand);
      expect(getBranding(` ${name.toUpperCase()} `)).toBe(brand);
    },
  );

  it("gives no two providers the same colours", () => {
    const all = getAllProviders().map((p) => getBranding(p.id));
    expect(all).toHaveLength(9);
    expect(new Set(all).size).toBe(9);
  });

  it("knows the other ids stored rows have used", () => {
    expect(getBranding("randox-health")).toBe(getBranding("randox"));
    expect(getBranding("goodbody")).toBe(getBranding("goodbody-clinic"));
    expect(getBranding("edge")).toBe(getBranding("sports-blood-tests"));
  });

  it("gives a category, an empty name or an object's own words no colours", () => {
    for (const other of ["general-health", "", "constructor", "Knowledge"])
      expect(getBranding(other)).toBeNull();
    expect(getBranding(undefined as unknown as string)).toBeNull();
  });
});
