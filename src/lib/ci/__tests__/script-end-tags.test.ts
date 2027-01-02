import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { edgePublicationDate } from "@/lib/edge-source";
import { articlePublicationDate } from "../../../../supabase/functions/_shared/blog/edge-articles";
import { readLmlProduct } from "../../../../supabase/functions/_shared/scrape/lml-product";
import { parseLolaProductPage } from "../../../../supabase/functions/_shared/scrape/lola-page-sync";
import { readRandoxProduct } from "../../../../supabase/functions/_shared/scrape/randox-product-state";

/**
 * A browser ends a script at "</script" followed by white space, "/" or ">".
 * A pattern that accepts "</script>" only reads past any other form, so page
 * data goes through scriptBodies() in _shared/scrape/html.ts.
 */
const sources = ["src", "supabase/functions"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter(
      (name) =>
        /\.tsx?$/.test(name) &&
        !/\.test\.tsx?$|__tests__|_vendor|node_modules/.test(name),
    )
    .map((name) => join(root, name)),
);

/** In a pattern, or looked for as text: indexOf("</script>"), RegExp("..."). */
const ONE_FORM =
  /<\\\/script>|(?:indexOf|split|includes|replace(?:All)?|RegExp|endsWith)\(\s*["'`][^"'`\n]*<\/script>/i;

describe("script end tags", () => {
  it("no pattern accepts only one form of end tag", () => {
    expect(sources.length).toBeGreaterThan(500);
    expect(
      sources.filter((file) => ONE_FORM.test(readFileSync(file, "utf8"))),
    ).toEqual([]);
  });

  const ends = ["</script>", "</script >", "</script\t\n bar>", "</SCRIPT>"];
  const after = "<p>£9.00</p><script>later()</script>";
  const jsonLd = (value: unknown, end: string) =>
    `<script type="application/ld+json">${JSON.stringify(value)}${end}${after}`;

  it.each(ends)("every provider page reader accepts %j", (end) => {
    const dated = jsonLd({ datePublished: "2026-04-06T05:57:18.000Z" }, end);
    expect(edgePublicationDate(dated)).toBe("2026-04-06");
    expect(articlePublicationDate(dated)).toBe("2026-04-06");
    const product = {
      "@type": "Product",
      name: "Iron",
      offers: {
        "@type": "Offer",
        price: "45.00",
        priceCurrency: "GBP",
        availability: "https://schema.org/InStock",
      },
    };
    expect(readLmlProduct(jsonLd(product, end))?.price).toBe(45);
    expect(parseLolaProductPage(jsonLd(product, end))?.price).toBe(45);
    const state = { "service-details": { name: "AMH Test", price: 60 } };
    expect(
      readRandoxProduct(
        `<script id="ng-state" type="application/json">${JSON.stringify(state)}${end}${after}`,
      )?.price,
    ).toBe(60);
  });
});
