import { describe, expect, it } from "vitest";
import { newestDefinition } from "@/test/migration-file";

// scripts/sql-tests/run-ai-os.sh runs both functions. This holds their shape.
describe("affiliate functions, as the newest migration leaves them", () => {
  const sql = newestDefinition("public.import_affiliate_conversions");
  const rate = newestDefinition("public.affiliate_performance");

  it("keeps a valid click id when deduplicating conversions", () => {
    expect(sql).toContain(
      "max(click_raw) over (partition by provider_id, network_reference) as click_raw",
    );
    expect(sql).toContain("on c.click_id = d.click_raw::uuid");
    expect(sql).toMatch(
      /then lower\(trim\(r->>'click_id'\)\) end as click_raw/,
    );
  });

  it("bases conversion rate on attributed conversions only", () => {
    expect(rate).toContain("as attributed");
    expect(rate).toContain("sum(attributed)::numeric / sum(clicks)");
    expect(rate).not.toMatch(/conversions::numeric \/ clicks/);
    expect(rate).not.toMatch(/sum\(conversions\)::numeric/);
  });
});
