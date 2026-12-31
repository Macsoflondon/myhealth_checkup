import { describe, expect, it } from "vitest";
import { getAllProviders } from "@/constants/providers";
import { getProviderConfig } from "@/constants/providerTestPageConfig";

describe("the logo on a provider's test page", () => {
  it.each(getAllProviders().map((p) => [p.id, p.logo]))(
    "%s: a hashed file, not the copy in public/ with no cache lifetime",
    (id, logo) => {
      const shown = getProviderConfig(id)?.logo;
      expect(shown).toBeTruthy();
      for (const file of [shown, logo])
        expect(file).not.toContain("/lovable-uploads/");
    },
  );
});
