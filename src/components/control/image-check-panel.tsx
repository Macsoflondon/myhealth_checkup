import { DataTable, EmptyState, Panel } from "@/components/os/ui";
import type { ImageProblem } from "@/api/supabase/imageCheck.api";
import { useImageCheck } from "@/hooks/os/use-run-log";
import { formatDateTimeYear, formatInt, providerName } from "@/lib/os/format";
import { resolveTestCardImage } from "@/lib/resolve-test-card-image";
import { ReadState } from "./read-state";

const PROBLEM: Record<string, string> = {
  missing: "No picture stored",
  placeholder: "A placeholder, not the kit",
  unreachable: "The picture did not load",
  wrong_type: "The address is not a picture",
  wrong_host: "On another site's address",
};

/** The picture a visitor sees instead, or null when the card has none. */
function shownInstead(problem: ImageProblem): "ours" | "stored" | null {
  const shown = resolveTestCardImage({
    providerId: problem.provider_id,
    isAddon: false,
    imageUrl: problem.image_url,
    testName: problem.test_name ?? "",
  });
  if (!shown) return null;
  return shown === problem.image_url?.trim() ? "stored" : "ours";
}

/** What the weekly picture check found, and what visitors see as a result. */
export function ImageCheckPanel() {
  const check = useImageCheck();
  return (
    <Panel
      title="Latest picture check"
      subtitle="Every Monday the check opens the stored picture of each listed test. The site draws its own kit picture for many tests, so a stored one can be missing without leaving a card empty."
    >
      <ReadState query={check} what="The picture check">
        {({ checkedAt, providers, problems }) => {
          if (!checkedAt)
            return (
              <EmptyState title="No picture check has run yet">
                Run it from the list above.
              </EmptyState>
            );
          const rows = problems.map((problem) => ({
            problem,
            shown: shownInstead(problem),
          }));
          const toFix = rows.filter((row) => row.shown !== "ours");
          const total = providers.reduce((sum, p) => sum + p.total, 0);
          const fine = providers.reduce((sum, p) => sum + p.ok, 0);
          return (
            <div className="space-y-4">
              <p className="text-sm">
                {formatDateTimeYear(checkedAt)}: {formatInt(fine)} of{" "}
                {formatInt(total)} stored pictures are fine.{" "}
                {formatInt(rows.length - toFix.length)} of the rest show the
                site&apos;s own kit picture, so {formatInt(toFix.length)}{" "}
                {toFix.length === 1 ? "test needs" : "tests need"} a look.
              </p>
              <DataTable
                emptyText="No provider was checked."
                columns={[
                  { key: "provider", label: "Provider" },
                  { key: "total", label: "Checked", align: "right" },
                  { key: "ok", label: "Fine", align: "right" },
                  { key: "own", label: "Our picture shown", align: "right" },
                  { key: "look", label: "Needs a look", align: "right" },
                ]}
                rows={[...providers]
                  .sort((a, b) => b.total - b.ok - (a.total - a.ok))
                  .map((provider) => {
                    const own = rows.filter(
                      (row) => row.problem.provider_id === provider.providerId,
                    );
                    const look = own.filter((row) => row.shown !== "ours");
                    return {
                      key: provider.providerId,
                      cells: {
                        provider: providerName(provider.providerId),
                        total: formatInt(provider.total),
                        ok: formatInt(provider.ok),
                        own: formatInt(own.length - look.length),
                        look: formatInt(look.length),
                      },
                    };
                  })}
              />
              {toFix.length > 0 && (
                <DataTable
                  columns={[
                    { key: "test", label: "Needs a look" },
                    { key: "provider", label: "Provider" },
                    { key: "problem", label: "Problem" },
                    { key: "shown", label: "Visitors see" },
                  ]}
                  rows={toFix.map(({ problem, shown }) => ({
                    key: problem.id,
                    cells: {
                      test: (
                        <span className="break-words">
                          {problem.test_name ?? "Unnamed test"}
                        </span>
                      ),
                      provider: providerName(problem.provider_id),
                      problem: PROBLEM[problem.status] ?? problem.status,
                      shown: shown === null ? "No picture" : "The stored one",
                    },
                  }))}
                />
              )}
            </div>
          );
        }}
      </ReadState>
    </Panel>
  );
}
