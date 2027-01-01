import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Link } from "@/lib/router-compat";
import { BusyButton } from "../busy-button";
import { SectionShell } from "../SectionShell";
import { Input } from "@/components/ui/input";
import { adminSearch } from "@/lib/admin/control-data.functions";
import { actionErrorText } from "@/lib/admin/read-error";
import { SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH } from "@/lib/admin/control-data";

export default function SearchSection() {
  const [query, setQuery] = useState("");
  const runSearch = useServerFn(adminSearch);
  const search = useMutation({
    mutationFn: (text: string) => runSearch({ data: { query: text } }),
  });
  const trimmed = query.trim();
  const canSearch = trimmed.length >= SEARCH_MIN_LENGTH && !search.isPending;
  const submit = () => {
    if (canSearch) search.mutate(trimmed);
  };
  const total = (search.data ?? []).reduce((sum, g) => sum + g.hits.length, 0);

  return (
    <SectionShell title="Global search">
      <form
        className="mb-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor="control-search" className="sr-only">
          Search tests, providers, alerts and incidents
        </label>
        <Input
          id="control-search"
          placeholder="Test name, provider, alert text or an id"
          value={query}
          maxLength={SEARCH_MAX_LENGTH}
          onChange={(event) => setQuery(event.target.value)}
        />
        <BusyButton
          type="submit"
          busy={search.isPending}
          busyText="Searching"
          disabled={!canSearch}
        >
          {search.isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              Searching
            </>
          ) : (
            "Search"
          )}
        </BusyButton>
      </form>
      <p className="mb-6 text-xs text-muted-foreground">
        Searches master tests, active provider tests, providers, scraper alerts
        and security incidents by name or id. Up to 10 results per group.
      </p>

      {search.isError && (
        <p role="alert" className="text-sm text-destructive">
          The search could not be run. {actionErrorText(search.error)}
        </p>
      )}
      {search.data && total === 0 && (
        <p className="text-sm text-muted-foreground">No matches found.</p>
      )}
      <div className="space-y-4">
        {(search.data ?? [])
          .filter((group) => group.hits.length > 0)
          .map((group) => (
            <section
              key={group.key}
              aria-label={group.label}
              className="rounded-xl border bg-card p-4"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  {group.label} ({group.hits.length})
                </h3>
                <Link
                  to={`/control/${group.section}`}
                  className="text-sm font-medium text-primary underline underline-offset-2"
                >
                  Open {group.sectionLabel}
                </Link>
              </div>
              <ul className="divide-y">
                {group.hits.map((hit) => (
                  <li key={hit.id} className="py-2">
                    <Link
                      to={`/control/${group.section}`}
                      className="block rounded-md px-1 py-1 hover:bg-muted/60"
                    >
                      <span className="block text-sm font-medium">
                        {hit.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {hit.detail}
                      </span>
                      <span className="block font-mono text-xs text-muted-foreground">
                        {hit.id}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
    </SectionShell>
  );
}
