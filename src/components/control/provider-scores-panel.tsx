import { useId, useState } from "react";
import type { ProviderScoreRow } from "@/api/supabase/provider-scores.api";
import { DataTable, Panel, StatusPill } from "@/components/os/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useProviderScores,
  useSetProviderScoreHidden,
} from "@/hooks/os/use-provider-scores";
import { errorText } from "@/lib/admin/read-error";
import { formatDateTime, providerName } from "@/lib/os/format";
import {
  listingAddress,
  SCORE_CHECK_HOURS,
} from "../../../supabase/functions/_shared/review-scores";
import { ConfirmButton } from "./confirm-button";
import { ReadState } from "./read-state";

const MIN_REASON = 10;

function State({ row }: { row: ProviderScoreRow }) {
  if (row.hidden_at)
    return (
      <span className="block min-w-48 space-y-1">
        <StatusPill tone="warn">Removed by an admin</StatusPill>
        <span className="block break-words text-xs text-muted-foreground">
          {formatDateTime(row.hidden_at)}: {row.hidden_reason}
        </span>
      </span>
    );
  return (
    <span className="block min-w-48 space-y-1">
      <StatusPill tone={row.rating === null ? "idle" : "ok"}>
        {row.rating === null ? "No score to show" : "Score stored"}
      </StatusPill>
      {row.last_error && (
        <span className="block break-words text-xs text-muted-foreground">
          {row.last_error}
        </span>
      )}
    </span>
  );
}

/**
 * The review scores providers state, and the way to take one off the site at
 * once after a credible report (the review scores policy promises it).
 */
export function ProviderScoresPanel() {
  const scores = useProviderScores();
  const change = useSetProviderScoreHidden();
  const [chosen, setChosen] = useState<ProviderScoreRow | null>(null);
  const [reason, setReason] = useState("");
  const reasonId = useId();

  const choose = (row: ProviderScoreRow | null) => {
    change.reset();
    setReason("");
    setChosen(row);
  };
  const hide = chosen?.hidden_at === null;
  const name = chosen ? providerName(chosen.provider_id) : "";

  return (
    <Panel
      title="Review scores"
      subtitle={`The score each provider states on its own website, checked about every ${SCORE_CHECK_HOURS} hours. A score you remove stays off the site until you put it back.`}
    >
      <ReadState query={scores} what="The review scores">
        {(rows) => (
          <DataTable
            emptyText="No provider has a review score row."
            columns={[
              { key: "provider", label: "Provider" },
              { key: "score", label: "Score" },
              { key: "state", label: "State" },
              { key: "checked", label: "Last read" },
              { key: "action", label: "Action" },
            ]}
            rows={rows.map((row) => {
              const listing = listingAddress(row.source ?? "", row.listing_url);
              return {
                key: row.provider_id,
                cells: {
                  provider: providerName(row.provider_id),
                  score:
                    row.rating === null ? (
                      "–"
                    ) : listing ? (
                      <a
                        href={listing}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2"
                      >
                        {row.rating.toFixed(1)} on {row.source}
                      </a>
                    ) : (
                      `${row.rating.toFixed(1)} on ${row.source}`
                    ),
                  state: <State row={row} />,
                  checked: (
                    <span className="whitespace-nowrap text-xs">
                      {row.checked_at ? formatDateTime(row.checked_at) : "–"}
                    </span>
                  ),
                  action:
                    row.hidden_at || row.rating !== null ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-10"
                        onClick={() => choose(row)}
                      >
                        {row.hidden_at ? "Put back" : "Remove"}
                        <span className="sr-only">
                          {" "}
                          {providerName(row.provider_id)} score
                        </span>
                      </Button>
                    ) : (
                      "–"
                    ),
                },
              };
            })}
          />
        )}
      </ReadState>

      {chosen && (
        <div className="space-y-3 rounded-lg border p-3">
          <label htmlFor={reasonId} className="block text-sm font-medium">
            {hide
              ? `Why are you removing the ${name} score?`
              : `Why are you putting the ${name} score back?`}
          </label>
          <Textarea
            id={reasonId}
            value={reason}
            maxLength={500}
            rows={2}
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            At least {MIN_REASON} characters. It goes in the admin log. Leave
            out the name and details of whoever reported it.
          </p>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              size="sm"
              className="h-10"
              destructive={hide}
              variant={hide ? "destructive" : "default"}
              disabled={reason.trim().length < MIN_REASON}
              pending={change.isPending}
              title={
                hide
                  ? `Remove the ${name} score?`
                  : `Put the ${name} score back?`
              }
              description={
                hide
                  ? "Visitors stop seeing the score at once on pages they open from now on. The checks go on, and it stays removed until you put it back."
                  : "Visitors see the score again if the last check found it and its listing."
              }
              confirmLabel={hide ? "Remove score" : "Put score back"}
              onConfirm={() =>
                change.mutate(
                  { providerId: chosen.provider_id, hidden: hide, reason },
                  { onSuccess: () => setChosen(null) },
                )
              }
            >
              {hide ? "Remove score" : "Put score back"}
            </ConfirmButton>
            <Button
              size="sm"
              variant="outline"
              className="h-10"
              onClick={() => choose(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {change.isError && (
        <p role="alert" className="text-sm text-rose-700">
          Nothing was changed. {errorText(change.error)}
        </p>
      )}
      {change.isSuccess && !chosen && (
        <p role="status" className="text-sm">
          {providerName(change.variables.providerId)}:{" "}
          {change.variables.hidden
            ? "the score is off the site."
            : "the score is back."}
        </p>
      )}
    </Panel>
  );
}
