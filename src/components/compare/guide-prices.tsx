import { useQuery } from "@tanstack/react-query";
import type { FetchQueryOptions, QueryKey } from "@tanstack/react-query";
import { Link } from "@/lib/router-compat";
import { PriceTable, checkedLabel } from "@/components/compare/price-table";
import type { PriceTables } from "@/services/blood-tests-hub";

/** What a guide's loader has read. Null while it is unread or the read failed. */
export function useGuidePrices<T extends PriceTables, K extends QueryKey>(
  query: FetchQueryOptions<T, Error, T, K>,
): PriceTables | null {
  return useQuery(query).data ?? null;
}

/** The price tables of a guide, or a sentence in their place when unread. */
export function GuidePrices({ tables }: { tables: PriceTables | null }) {
  if (!tables)
    return (
      <p role="status">
        We could not load the prices.{" "}
        <Link to="/compare" className="underline underline-offset-4">
          Compare tests and prices
        </Link>
      </p>
    );
  const checked = checkedLabel(tables);
  return (
    <>
      <p>
        We read these prices from each provider's own website. Each covers
        taking the sample.{checked && ` Prices checked ${checked}.`}
      </p>
      {tables.groups.map((group) => (
        <PriceTable key={group.key} group={group} />
      ))}
    </>
  );
}
