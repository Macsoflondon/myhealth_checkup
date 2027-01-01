import { expect, it } from "vitest";
import { getComparePanel } from "@/lib/comparePanels";
import {
  buildHomepageComparisonPanels,
  type HomepageComparisonRow,
} from "@/services/homepage-comparison-service";
import { HUB_GROUPS } from "@/services/blood-tests-hub";

const row = (provider_id: string, test_name: string, price: number) =>
  ({
    id: test_name,
    provider_id,
    test_name,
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
    biomarker_count: 3,
    turnaround_days_text: null,
    price_checked_at: null,
  }) satisfies HomepageComparisonRow;

it("a provider's thyroid function test is not its test for people on thyroid medicine", () => {
  const [panel] = buildHomepageComparisonPanels([
    row("medichecks", "Underactive Thyroid Levothyroxine Monitoring", 35),
    row("medichecks", "Thyroid Antibodies Blood Test", 36),
    row("medichecks", "Thyroid Function Blood Test", 45),
    row("clinilabs", "Thyroid Function Blood Test ", 75),
  ]);
  expect(panel?.rows.map(({ price }) => price)).toEqual([45, 75]);
});

it("the panel and the hub's thyroid table leave out the same tests", () => {
  const hub = HUB_GROUPS.find(({ key }) => key === "thyroid")!;
  expect(getComparePanel("thyroid")?.excludeNames?.join("|")).toBe(
    hub.exclude?.source,
  );
});
