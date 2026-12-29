import { DataTable, Panel } from "@/components/os/ui";
import { usePriceChanges } from "@/hooks/os/use-control-figures";
import {
  formatDateTimeYear,
  formatGbp,
  formatInt,
  providerName,
} from "@/lib/os/format";
import { ReadState } from "./read-state";

export const PRICE_CHANGE_DAYS = 90;

/** Each change of a listed test's own price, newest first. */
export function PriceChangesPanel() {
  const changes = usePriceChanges(PRICE_CHANGE_DAYS);
  return (
    <Panel
      title={`Price changes, last ${PRICE_CHANGE_DAYS} days`}
      subtitle="The provider's price before collection and review fees. Recorded for every provider since 29/12/2026, and before that for Medichecks, Clinilabs and Lola Health only."
    >
      <ReadState query={changes} what="The price changes">
        {({ total, rows }) => (
          <div className="space-y-3">
            {total > rows.length && (
              <p className="text-xs text-muted-foreground">
                The newest {rows.length} of {formatInt(total)} are listed.
              </p>
            )}
            <DataTable
              emptyText={`No price changed in the last ${PRICE_CHANGE_DAYS} days.`}
              columns={[
                { key: "when", label: "When" },
                { key: "test", label: "Test" },
                // Not "Was" and "Now": an older row's new price is not today's.
                { key: "old", label: "From", align: "right" },
                { key: "new", label: "To", align: "right" },
                { key: "change", label: "Change", align: "right" },
              ]}
              rows={rows.map((row) => {
                const change = row.new_price - row.old_price;
                return {
                  key: String(row.id),
                  cells: {
                    when: (
                      <span className="whitespace-nowrap text-xs">
                        {formatDateTimeYear(row.changed_at)}
                      </span>
                    ),
                    test: (
                      <span className="block min-w-40 break-words">
                        {row.test_name}
                        <span className="block text-xs text-muted-foreground">
                          {providerName(row.provider_id)}
                        </span>
                      </span>
                    ),
                    old: formatGbp(row.old_price),
                    new: formatGbp(row.new_price),
                    change: `${change > 0 ? "+" : "−"}${formatGbp(Math.abs(change))}`,
                  },
                };
              })}
            />
          </div>
        )}
      </ReadState>
    </Panel>
  );
}
