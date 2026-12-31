import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The canonical test page (/provider/:providerId/tests/:testId, 765 pages) is
 * built by its own template, not by MainLayout. It rendered a header and no
 * footer, so the page that holds the booking link showed no medical disclaimer
 * and no legal, complaints or company links (found 30/12/2026).
 */
const template = readFileSync(
  "src/components/templates/ProviderTestDetailTemplate.tsx",
  "utf8",
);
const footer = readFileSync("src/components/layout/Footer.tsx", "utf8");

describe("test detail page chrome", () => {
  it("renders the site footer on the test page and on its not-found page", () => {
    expect(template).toContain(
      'import Footer from "@/components/layout/Footer";',
    );
    const exported = template.slice(
      template.indexOf("export default function ProviderTestDetailTemplate"),
    );
    // Once after the page body and once in the "test not found" page.
    expect(exported.match(/<Footer \/>/g) ?? []).toHaveLength(2);
  });

  it("keeps the visible medical disclaimer in the footer", () => {
    expect(footer).toContain("Medical disclaimer:");
    expect(footer).toMatch(/does not constitute\s+medical advice/);
    const at = footer.indexOf("data-disclaimer");
    expect(at).toBeGreaterThan(-1);
    expect(footer.slice(at - 200, at + 200)).not.toMatch(/\bhidden\b/);
  });

  it("names the reviewer in the footer, and no page hides text for crawlers", () => {
    // Until 31/12/2026 the root document carried a hidden paragraph with the
    // disclaimer and the reviewer, which only a search engine read.
    expect(footer).toMatch(/reviewed by Nathanial Smith/);
    expect(footer).toContain('to="/about/medical-review"');
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    expect(root).not.toMatch(/<\w+\s+hidden\b/);
    expect(root).not.toContain("static-medical-disclaimer");
  });
});
