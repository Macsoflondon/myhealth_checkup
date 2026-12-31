import { describe, expect, it } from "vitest";
import {
  CATEGORY_MENU_ICONS,
  textSafeAccent,
} from "@/components/header/menuIcons";
import { getBranding } from "@/data/providerBranding";
import { blend, contrastRatio, readableOnOwnTint } from "@/lib/contrast";

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as [
    number,
    number,
    number,
  ];

describe("contrast", () => {
  it("agrees with the WCAG figures in the review", () => {
    const ratio = (a: string, b: string) =>
      contrastRatio(rgb(a), rgb(b)).toFixed(2);
    expect(ratio("#000000", "#ffffff")).toBe("21.00");
    expect(ratio("#ffffff", "#22c0d4")).toBe("2.20");
    expect(ratio("#e70d69", "#fff5f9")).toBe("4.22");
  });

  it("gives a category label a colour that reads on its own tint", () => {
    const accents = [
      ...Object.values(CATEGORY_MENU_ICONS).map((entry) => entry.color),
      ...["medichecks", "goodbody-clinic", "randox", "lola-health", "clinilabs"]
        .map((id) => getBranding(id)?.primary)
        .filter((hex): hex is string => Boolean(hex)),
      "#ffff00",
    ];
    for (const accent of accents) {
      const text = readableOnOwnTint(textSafeAccent(accent), 0.1);
      const ground = blend(rgb(accent), [255, 255, 255], 0.1);
      expect(
        contrastRatio(rgb(text), ground),
        `${accent} as ${text}`,
      ).toBeGreaterThanOrEqual(4.45);
    }
  });

  it("leaves a readable colour, and a value that is no hex, alone", () => {
    expect(readableOnOwnTint("#081129", 0.1)).toBe("#081129");
    expect(readableOnOwnTint("hsl(1 2% 3%)", 0.1)).toBe("hsl(1 2% 3%)");
  });
});
