import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { providerForHost } from "@/lib/affiliate/affiliate-config";

/**
 * A link from a public page to a provider's website says whether it can earn
 * us commission, from the settings the booking links use: its rel comes from
 * providerLinkRel or providerUrlRel (src/lib/affiliate/commission-disclosure.ts),
 * which add "sponsored" only for a provider whose links carry a referral code
 * or a sub-ID. Until 31/12/2026 the "Visit the ... website" links had no such
 * mark. Until 02/01/2027 a constant marked every link as paid while no
 * provider paid us.
 *
 * A provider's blog articles, ratings and register entries are sources, not
 * places to buy, and are not held here. Nor are Crux Control's own pages.
 */
const PROVIDER_ADDRESS =
  /\b(?:test|row|offer|item)\.url\b|[bB]ooking_?[uU]rl|affiliateUrl|fallbackUrl|[wW]ebsite|buildProvider(?:Booking|Website)Url/;
const ADMIN = /^src\/(?:components\/(?:control|admin|os)\/|pages\/Admin)/;

/** The opening tag of each link whose address is a provider's. */
const providerLinks = (source: string): string[] =>
  [...source.matchAll(/<a\s[\s\S]*?(?:\n\s*>|[^=]>)/g)]
    .map(([tag]) => tag)
    .filter((tag) => {
      // An address typed into the page.
      const typed = /\bhref=(?:\{\s*)?["'`](https?:\/\/[^"'`]+)["'`]/.exec(tag);
      if (typed) return providerForHost(new URL(typed[1]!).hostname) !== null;
      const at = tag.indexOf("href={");
      if (at < 0) return false;
      // The href alone: up to the next attribute's own line.
      const href = tag.slice(at).split(/\}\s*\n|\}\s+[a-zA-Z{]/)[0] ?? "";
      return PROVIDER_ADDRESS.test(href);
    });
const marked = (tag: string) => /\brel=\{provider(?:Link|Url)Rel\(/.test(tag);

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return files(path);
    return /\.tsx$/.test(path) && !/\.test\.tsx$/.test(path) ? [path] : [];
  });

it("guard recognises a provider link and its marking", () => {
  const link = (rest: string) =>
    providerLinks(`<a\n  href={providerWebsite}\n  ${rest}\n>`);
  expect(link('rel="noopener noreferrer"').map(marked)).toEqual([false]);
  expect(link('rel="noopener noreferrer sponsored"').map(marked)).toEqual([
    false,
  ]);
  expect(link("rel={providerUrlRel(providerWebsite)}").map(marked)).toEqual([
    true,
  ]);
  expect(
    link('rel={providerLinkRel(provider.id, "noopener")}').map(marked),
  ).toEqual([true]);
  expect(providerLinks("<a href={test.url}>Book</a>")).toHaveLength(1);
  expect(providerLinks("<a\n  href={article.url}\n>")).toEqual([]);
  expect(
    providerLinks('<a href="https://www.medichecks.com/x" rel="noopener">'),
  ).toHaveLength(1);
  expect(providerLinks('<a href="https://www.nhs.uk/x">')).toEqual([]);
});

it("a script opens a provider's page only through openAffiliateUrl", () => {
  const OPENS =
    /window\.open\(\s*[^)]*?(?:\b(?:test|row|offer|item)\.url\b|[bB]ooking_?[uU]rl|affiliateUrl|[wW]ebsite)/;
  expect(OPENS.test('window.open(test.url, "_blank")')).toBe(true);
  expect(
    files("src")
      .filter((path) => !ADMIN.test(path))
      .filter((path) => OPENS.test(readFileSync(path, "utf8"))),
  ).toEqual([]);
});

it("every public link to a provider takes its rel from the link settings", () => {
  const links = files("src")
    .filter((path) => !ADMIN.test(path))
    .flatMap((path) =>
      providerLinks(readFileSync(path, "utf8")).map((tag) => ({ path, tag })),
    );
  expect(links.length).toBeGreaterThan(8);
  expect(
    links.filter(({ tag }) => !marked(tag)).map(({ path }) => path),
  ).toEqual([]);
});
