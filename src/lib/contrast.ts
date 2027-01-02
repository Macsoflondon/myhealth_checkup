/** WCAG 2.2 contrast, for colours the code picks (a category or a provider). */

type Rgb = readonly [number, number, number];

const parseHex = (value: string): Rgb | null => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const channel = (at: number) => parseInt(full.slice(at, at + 2), 16);
  return [channel(0), channel(2), channel(4)];
};

const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The ratio between two solid colours, from 1 to 21. */
export const contrastRatio = (a: Rgb, b: Rgb): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
};

/** `top` at `alpha` over `under`. */
export const blend = (top: Rgb, under: Rgb, alpha: number): Rgb =>
  [0, 1, 2].map((i) =>
    Math.round(top[i]! * alpha + under[i]! * (1 - alpha)),
  ) as unknown as Rgb;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/**
 * The colour, darkened only as far as text needs to reach 4.5:1 on white and
 * on a tint of the colour itself. A value that is not a hex passes through.
 */
export const readableOnOwnTint = (hex: string, tint: number): string => {
  const colour = parseHex(hex);
  if (!colour) return hex;
  const ground = blend(colour, WHITE, tint);
  for (let keep = 1; keep > 0; keep -= 0.05) {
    const text = blend(colour, BLACK, keep);
    if (contrastRatio(text, ground) >= 4.5)
      return keep === 1
        ? hex
        : `#${text.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  }
  return "#000000";
};
