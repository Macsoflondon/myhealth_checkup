import { publicCatalogueRead } from "./public-catalogue-memo";
import { supabase } from "@/integrations/supabase/client";
import { PROVIDER_NAMES, getSupportedProviderIds } from "@/constants/providers";
import type { CatalogueComparisonPanel } from "@/design-system/live-catalogue-comparison";
import { COMPARE_PANELS } from "@/lib/comparePanels";
import { matchesComparisonName } from "@/lib/homepage-comparisons";
import {
  describeBiomarkers,
  displayTurnaround,
} from "@/lib/resolve-test-fields";
import {
  routeNote,
  routePriceText,
  type CollectionRouteKey,
  type RouteOffer,
} from "@/lib/collection-routes";
import { priceRows } from "@/lib/viewPricing";
import { withoutSoldOut } from "./sold-out-tests";

export interface HomepageComparisonRow {
  id: string | null;
  provider_id: string | null;
  test_name: string | null;
  price: number | null;
  /** Every route with its own whole price, cheapest first. */
  collection_routes: readonly RouteOffer[];
  biomarker_count: number | null;
  biomarkers_list?: unknown;
  biomarkers_listed?: number | null;
  turnaround_days_text: string | null;
  price_checked_at: string | null;
}

/** A row before its prices are merged from unified_provider_tests. */
type UnpricedRow = Omit<
  HomepageComparisonRow,
  "price" | "collection_routes" | "price_checked_at"
>;

const offerFor = (row: HomepageComparisonRow, route: CollectionRouteKey) =>
  row.collection_routes.find(
    (offer) => offer.route === route && offer.total != null,
  );

export const HOMEPAGE_PANEL_COLUMNS =
  "id, provider_id, test_name, biomarker_count, biomarkers_listed, turnaround_days_text";
export const HOMEPAGE_PANEL_NAME_FILTER = [
  ...new Set(
    Object.values(COMPARE_PANELS).flatMap((panel) => panel.includeNames),
  ),
]
  .map((fragment) => `test_name.ilike.%${fragment}%`)
  .join(",");

export async function getHomepageComparisonPanels(): Promise<
  CatalogueComparisonPanel[]
> {
  return publicCatalogueRead(
    "homepage-compact-panels-routes",
    async () => {
      const { data, error } = await supabase
        .from("unified_provider_tests")
        .select(HOMEPAGE_PANEL_COLUMNS)
        .eq("is_addon", false)
        .in("provider_id", getSupportedProviderIds())
        .gt("price", 0)
        .or(HOMEPAGE_PANEL_NAME_FILTER)
        .returns<UnpricedRow[]>();
      if (error) throw error;
      // A sold-out test is never a provider's cheapest price.
      const rows = await withoutSoldOut(await priceRows(data ?? []));
      const panels = buildHomepageComparisonPanels(rows);
      const ids = [
        ...new Set(panels.flatMap((panel) => panel.rows.map((row) => row.id))),
      ];
      if (!ids.length) return panels;
      // Preserve source-backed count/panel labels: heavy arrays only for the rows actually shown.
      const { data: markerRows, error: markerError } = await supabase
        .from("unified_provider_tests")
        .select("id, biomarkers_list, biomarker_count")
        .in("id", ids);
      if (markerError) throw markerError;
      const worded = new Map(rows.map((row) => [row.id, row.count_label]));
      const markers = new Map(
        (markerRows ?? []).map((row) => [
          row.id,
          describeBiomarkers({ ...row, count_label: worded.get(row.id) }),
        ]),
      );
      return panels.map((panel) => ({
        ...panel,
        rows: panel.rows.map((row) => {
          const resolved = markers.get(row.id);
          return resolved
            ? {
                ...row,
                biomarkers: resolved.count,
                biomarkerLabel: resolved.label,
              }
            : row;
        }),
      }));
    },
    { shared: true },
  );
}

export function buildHomepageComparisonPanels(
  data: HomepageComparisonRow[],
): CatalogueComparisonPanel[] {
  return Object.entries(COMPARE_PANELS).flatMap(([slug, config]) => {
    const matches = (data ?? []).filter((row) => {
      const name = (row.test_name ?? "").toLowerCase();
      return (
        config.includeNames.some((fragment) =>
          matchesComparisonName(name, fragment),
        ) &&
        !(config.excludeNames ?? []).some((fragment) => name.includes(fragment))
      );
    });
    const providerCount = (route: CollectionRouteKey) =>
      new Set(
        matches.filter((row) => offerFor(row, route)).map((r) => r.provider_id),
      ).size;
    // Every price in a panel buys the same route, so the rows compare like
    // for like and the panel's heading is true of each of them.
    const route: CollectionRouteKey | null =
      providerCount("clinic") >= 2
        ? "clinic"
        : providerCount("home_kit") >= 2
          ? "home_kit"
          : null;
    if (!route) return [];
    const rows = matches
      .flatMap((row) => {
        const offer = offerFor(row, route);
        const price = offer?.total;
        if (
          !offer ||
          price == null ||
          row.price == null ||
          !row.id ||
          !row.provider_id ||
          !row.test_name
        )
          return [];
        const markers = describeBiomarkers(row);
        return [
          {
            id: row.id,
            provider: PROVIDER_NAMES[row.provider_id] ?? row.provider_id,
            testName: row.test_name,
            price,
            priceText: routePriceText(offer),
            biomarkers: markers.count,
            biomarkerLabel: markers.label,
            turnaround: displayTurnaround(row.turnaround_days_text),
            priceCheckedAt: row.price_checked_at,
            feeLabel: routeNote(offer, row.price),
          },
        ];
      })
      .sort((a, b) => a.price - b.price);
    const cheapest = [
      ...new Map(
        rows
          .slice()
          .reverse()
          .map((row) => [row.provider, row]),
      ).values(),
    ]
      .sort((a, b) => a.price - b.price)
      .slice(0, 4);
    if (cheapest.length < 2) return [];
    return [
      {
        slug,
        name: config.label
          .replace("Function", "function")
          .replace("Full Blood Count", "Full blood count")
          .replace("Male Hormone Panel", "Male hormones")
          .replace("Female Hormone Panel", "Female hormones"),
        methodLabel:
          route === "clinic" ? "Clinic blood draw" : "At-home test kit",
        rows: cheapest,
      },
    ];
  });
}
