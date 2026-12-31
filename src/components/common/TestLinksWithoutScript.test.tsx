import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { FIRST_TESTS } from "@/components/common/ShowMoreTests";
import { TestLinksWithoutScript } from "@/components/common/TestLinksWithoutScript";
import type { ProviderTestRow } from "@/hooks/queries/useProvidersByTestType";
import { TestProviders } from "@/test/test-providers";

const links = (html: string) =>
  html.match(/<a href="\/provider\/[^"]+"/g) ?? [];

describe("every test is one link away without a script", () => {
  it("lists a test sold two ways once, and escapes its name", () => {
    const html = renderToStaticMarkup(
      <TestLinksWithoutScript
        tests={[
          { id: "t1::home_kit", providerId: "randox", name: "A & B <kit>" },
          { id: "t1::clinic", providerId: "randox", name: "A & B <kit>" },
        ]}
      />,
    );
    expect(html).toMatch(/^<noscript>/);
    expect(links(html)).toHaveLength(1);
    expect(html).toContain("A &amp; B &lt;kit&gt;");
  });

  it("writes nothing when the listing shows every test", () => {
    expect(renderToStaticMarkup(<TestLinksWithoutScript tests={[]} />)).toBe(
      "",
    );
  });

  it("a long comparison table opens with 24 rows and links to every test", () => {
    const tests = Array.from({ length: 60 }, (_, i): ProviderTestRow => ({
      id: `t${i}`,
      testName: `Hormone panel ${i}`,
      provider: "medichecks",
      price: 40,
      collection_routes: [],
      homeKitAvailable: true,
      clinicVisitAvailable: false,
      gpReviewIncluded: false,
    }));
    const html = renderToStaticMarkup(
      <TestProviders>
        <GroupedTestsTable tests={tests} title="Hormones" />
      </TestProviders>,
    );
    expect(html.match(/aria-expanded/g)).toHaveLength(FIRST_TESTS);
    expect(html).toContain("Showing 24 of 60 test types");
    expect(links(html)).toHaveLength(60);
  });
});
