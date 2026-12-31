import { readFileSync } from "node:fs";
import { blend, contrastRatio } from "@/lib/contrast";

type Rgb = readonly [number, number, number];
interface Paint {
  rgb: Rgb;
  alpha: number;
}

const TOKENS = new Map(
  [
    ...readFileSync("src/styles.css", "utf8").matchAll(
      /--color-([a-z-]+):\s*(#[0-9a-f]{6}|rgba?\([^)]*\))/gi,
    ),
  ].map((match) => [match[1]!, match[2]!]),
);
/** The few plain Tailwind and shadcn colours the audited components use. */
const PLAIN: Record<string, string> = {
  white: "#ffffff",
  background: "#ffffff",
  "slate-100": "#f1f5f9",
  "slate-600": "#475569",
  "slate-700": "#334155",
  "emerald-700": "#047857",
  "muted-foreground": "#526076",
};

const parse = (value: string): Paint | null => {
  const text = value.trim();
  const token = /^var\(--color-([a-z-]+)\)$/.exec(text)?.[1];
  if (token) return parse(TOKENS.get(token) ?? "");
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(text);
  if (hex) {
    const at = (i: number) => parseInt(hex[1]!.slice(i, i + 2), 16);
    return {
      rgb: [at(0), at(2), at(4)],
      alpha: hex[2] ? parseInt(hex[2], 16) / 255 : 1,
    };
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text)?.[1]?.split(",").map(Number);
  return rgb ? { rgb: [rgb[0]!, rgb[1]!, rgb[2]!], alpha: rgb[3] ?? 1 } : null;
};

/** A colour set at rest by a class: text-brand-navy/80, bg-[#081129]. */
const fromClass = (el: Element, kind: "text" | "bg"): Paint | null => {
  for (const name of [...el.classList].reverse()) {
    const match = new RegExp(
      `^!?${kind}-(\\[#[0-9a-f]{6}\\]|[a-z0-9-]+)(?:/(\\d+))?$`,
      "i",
    ).exec(name);
    if (!match) continue;
    const key = match[1]!;
    const paint = parse(
      key.startsWith("[")
        ? key.slice(1, -1)
        : (TOKENS.get(key) ?? PLAIN[key] ?? ""),
    );
    if (paint)
      return {
        ...paint,
        alpha: match[2] ? Number(match[2]) / 100 : paint.alpha,
      };
  }
  return null;
};

const own = (el: Element, kind: "text" | "bg"): Paint | null => {
  const style = (el as HTMLElement).style;
  const inline =
    kind === "text"
      ? style?.color
      : style?.backgroundColor || style?.background;
  return (inline && parse(inline)) || fromClass(el, kind);
};

const ground = (el: Element | null, root: Element, page: Rgb): Rgb => {
  if (!el || !root.contains(el)) return page;
  const paint = own(el, "bg");
  if (!paint) return ground(el.parentElement, root, page);
  return paint.alpha === 1
    ? paint.rgb
    : blend(paint.rgb, ground(el.parentElement, root, page), paint.alpha);
};
const ink = (el: Element | null): Paint | null =>
  el ? (own(el, "text") ?? ink(el.parentElement)) : null;

const inherited = (
  el: Element | null,
  name: "fontSize" | "fontWeight",
): string =>
  el
    ? (el as HTMLElement).style?.[name] || inherited(el.parentElement, name)
    : "";

/**
 * Text under 4.5:1 (3:1 when large) at rest, as "ratio text". It reads inline
 * styles and colour classes inside `root` (`page` is the colour behind it), so a colour it cannot resolve is not judged.
 */
export const lowContrastText = (
  root: Element,
  page: Rgb = [255, 255, 255],
): string[] =>
  [...root.querySelectorAll("*")].flatMap((el) => {
    const text = [...el.childNodes]
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent?.trim())
      .join(" ")
      .trim();
    const paint = ink(el);
    if (!text || !paint || el.closest("svg, style")) return [];
    const under = ground(el, root, page);
    const ratio = contrastRatio(
      paint.alpha === 1 ? paint.rgb : blend(paint.rgb, under, paint.alpha),
      under,
    );
    const size = parseFloat(inherited(el, "fontSize")) || 0;
    const bold = Number(inherited(el, "fontWeight")) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    return ratio < (large ? 3 : 4.5) ? [`${ratio.toFixed(2)} ${text}`] : [];
  });
