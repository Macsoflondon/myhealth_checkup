import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import {
  buildHomepageComparisonPanels,
  HOMEPAGE_PANEL_COLUMNS,
  HOMEPAGE_PANEL_NAME_FILTER,
  type HomepageComparisonRow,
} from "../homepage-comparison-service";

const row = (
  id: string,
  provider: string,
  name: string,
  price: number,
): HomepageComparisonRow => ({
  id,
  provider_id: provider,
  test_name: name,
  price,
  collection_routes: [
    {
      route: "clinic",
      label: "Clinic blood draw",
      cost: "included",
      fee: 0,
      total: price,
    },
  ],
  biomarker_count: 12,
  biomarkers_listed: 12,
  turnaround_days_text: "2 days",
  price_checked_at: null,
});
describe("bounded homepage comparison query", () => {
  it("filters panel names upstream without fetching full biomarker arrays", () => {
    expect(HOMEPAGE_PANEL_NAME_FILTER).toContain(
      "test_name.ilike.%full blood count%",
    );
    expect(HOMEPAGE_PANEL_NAME_FILTER).toContain("test_name.ilike.%thyroid%");
    expect(HOMEPAGE_PANEL_COLUMNS.split(", ").includes("biomarkers_list")).toBe(
      false,
    );
    expect(HOMEPAGE_PANEL_COLUMNS).toContain("biomarkers_listed");
  });
  it("keeps cheapest-per-provider ordering and excludes female tests from male panels", () => {
    const panels = buildHomepageComparisonPanels([
      row("a", "medichecks", "Full Blood Count", 59),
      row("b", "clinilabs", "Full Blood Count", 50),
      row("c", "medichecks", "Full Blood Count", 70),
      row("d", "medichecks", "Female Hormone Panel", 79),
      row("e", "clinilabs", "Female Hormone Panel", 59),
    ]);
    expect(
      panels
        .find((panel) => panel.slug === "full-blood-count")
        ?.rows.map((item) => item.id),
    ).toEqual(["b", "a"]);
    expect(panels.some((panel) => panel.slug === "male-hormones")).toBe(false);
    expect(
      panels
        .find((panel) => panel.slug === "full-blood-count")
        ?.rows.map((item) => item.price),
    ).toEqual([50, 59]);
  });
  it("prices every row by the route the panel names", () => {
    const kitAndClinic = (
      id: string,
      provider: string,
      kit: number,
      clinic: number | null,
    ): HomepageComparisonRow => ({
      ...row(id, provider, "Full Blood Count", kit),
      collection_routes: [
        {
          route: "home_kit",
          label: "At-home kit",
          cost: "included",
          fee: 0,
          total: kit,
        },
        {
          route: "clinic",
          label: "Clinic blood draw",
          cost: clinic == null ? "not_stated" : "from",
          fee: clinic == null ? null : clinic - kit,
          total: clinic,
        },
      ],
    });
    const panel = (rows: HomepageComparisonRow[]) =>
      buildHomepageComparisonPanels(rows).find(
        ({ slug }) => slug === "full-blood-count",
      );
    const clinicPanel = panel([
      kitAndClinic("a", "medichecks", 29, 64),
      kitAndClinic("b", "goodbody-clinic", 49, 69),
    ]);
    expect(clinicPanel?.methodLabel).toBe("Clinic blood draw");
    expect(
      clinicPanel?.rows.map((item) => [item.priceText, item.feeLabel]),
    ).toEqual([
      ["From £64.00", "£29 test + clinic visit from £35"],
      ["From £69.00", "£49 test + clinic visit from £20"],
    ]);
    // One clinic price is unknown, so the panel compares the kits instead.
    const kitPanel = panel([
      kitAndClinic("a", "medichecks", 29, 64),
      kitAndClinic("b", "goodbody-clinic", 49, null),
    ]);
    expect(kitPanel?.methodLabel).toBe("At-home test kit");
    expect(kitPanel?.rows.map((item) => item.price)).toEqual([29, 49]);
  });
});
