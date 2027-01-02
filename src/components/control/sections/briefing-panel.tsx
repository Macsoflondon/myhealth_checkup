import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { ConfirmButton } from "@/components/control/confirm-button";
import { LoadingRows, Panel, StatusPill } from "@/components/os/ui";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatInt, formatTime } from "@/lib/os/format";
import { formatFactValue } from "@/lib/os/insights";
import type {
  OsBriefResponse,
  OsFact,
  OsStatusResponse,
  OsStoredBrief,
} from "@/lib/os/types";
import { Link } from "@/lib/router-compat";

/** After this the figures have moved on, so the rule-based insights return. */
const SHOWN_FOR_MS = 6 * 60 * 60 * 1000;

/** The function gives the same briefing back inside this time. */
const REPEATED_FOR_MS = 10 * 60 * 1000;

const isRecentBrief = ({ brief }: OsStoredBrief, now: Date): boolean =>
  now.getTime() - Date.parse(brief.generated_at) < SHOWN_FOR_MS;

const sentence = (text: string): string =>
  /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;

/** Why there is no briefing to ask for, from the plugin's own status. */
function offNote(status: OsStatusResponse | undefined): string {
  const ai = status?.plugins.find((p) => p.plugin_id === "ai_briefing");
  return ai && !ai.enabled
    ? "The AI briefing is turned off in Plugins, so the rule-based insights are shown."
    : "The AI briefing has no working key. Open Plugins to see what it needs.";
}

export interface BriefingPanelProps {
  /** The figures are still loading. */
  loading: boolean;
  status: OsStatusResponse | undefined;
  statusError: string | null;
  /** The latest briefing for this range, with the figures it was written from. */
  stored: OsStoredBrief | null;
  writing: boolean;
  /** Why the last press gave no briefing. */
  problem: string | null;
  /** When the briefing the last press got back was written, if not a new one. */
  repeatedFrom?: string | null;
  /** Asks Claude for a new briefing. Uses AI credits. */
  onWrite: () => void;
  now: Date;
  windowLabel: string;
  /** The rule-based insights, shown when there is no recent briefing. */
  children: ReactNode;
}

/**
 * The AI briefing. Opening the page only reads the stored one: Claude is asked
 * when an admin presses the button, and at no other time.
 */
export function BriefingPanel({
  loading,
  status,
  statusError,
  stored,
  writing,
  problem,
  repeatedFrom = null,
  onWrite,
  now,
  windowLabel,
  children,
}: BriefingPanelProps) {
  if (loading)
    return (
      <Panel title="AI briefing" subtitle="Loading the figures.">
        <LoadingRows rows={4} />
      </Panel>
    );

  const available = status?.ai_available === true;
  const checking = status === undefined && !statusError;
  const recent = stored && isRecentBrief(stored, now) ? stored : null;
  const button = available && (
    <ConfirmButton
      variant="outline"
      size="sm"
      className="h-10"
      title={recent ? "Write a new briefing?" : "Write a briefing?"}
      description={
        recent
          ? "This uses Lovable AI credits and replaces the briefing on screen. Inside 10 minutes of the last one you get that one back."
          : "This uses Lovable AI credits. The briefing is written from the figures on this page."
      }
      confirmLabel={recent ? "Write a new one" : "Write the briefing"}
      pending={writing}
      icon={<Sparkles className="mr-2 h-4 w-4" aria-hidden />}
      onConfirm={onWrite}
    >
      {writing
        ? "Writing the briefing"
        : recent
          ? "Write a new one"
          : "Write a briefing"}
    </ConfirmButton>
  );
  const failure = problem && (
    <p role="alert" className="text-xs text-destructive">
      {`No briefing was written. ${sentence(problem)}`}
    </p>
  );

  if (recent)
    return (
      <Panel
        title="AI briefing"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="ok">Written by Claude</StatusPill>
            {button}
          </div>
        }
        source={{
          label: `Claude, model ${recent.brief.model ?? "not reported"}`,
          updatedAt: recent.brief.generated_at,
          window: windowLabel,
        }}
      >
        {failure}
        {repeatedFrom &&
          now.getTime() - Date.parse(repeatedFrom) < REPEATED_FOR_MS && (
            <p role="status" className="mb-3 text-xs text-muted-foreground">
              {`The briefing from ${formatTime(repeatedFrom)} is less than 10 minutes old, so no new one was written.`}
            </p>
          )}
        <BriefingText {...recent} />
      </Panel>
    );

  const note = statusError
    ? `The AI briefing could not be checked: ${sentence(statusError)} The rule-based insights are shown.`
    : checking
      ? "Checking whether a briefing can be written. The rule-based insights are shown."
      : !available
        ? offNote(status)
        : stored
          ? `The last briefing is from ${formatDateTime(stored.brief.generated_at)}, so the rule-based insights are shown.`
          : "No briefing has been written for this range yet, so the rule-based insights are shown.";
  return (
    <Panel
      title="AI briefing"
      actions={<StatusPill tone="idle">Rule-based</StatusPill>}
      source={{
        label: "Rule-based insights from the figures on this page",
        updatedAt: now.toISOString(),
        window: windowLabel,
      }}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {note}
            {available &&
              " A briefing uses Lovable AI credits and is shown for 6 hours."}
          </p>
          {button}
          {!available && !statusError && !checking && (
            <Button asChild variant="outline" size="sm" className="h-10">
              <Link to="/control/plugins">Open plugins</Link>
            </Button>
          )}
        </div>
        {failure}
        {children}
      </div>
    </Panel>
  );
}

const citeFact = (fact: OsFact): string =>
  `${fact.label}: ${formatFactValue(fact)}${fact.period ? ` (${fact.period})` : ""}`;

function BriefingText({
  brief,
  facts,
}: {
  brief: OsBriefResponse;
  facts: OsFact[];
}) {
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  return (
    <div className="space-y-4">
      {brief.headline && (
        <p className="text-base font-semibold leading-snug">{brief.headline}</p>
      )}
      <ul className="space-y-3">
        {brief.points.map((point) => (
          <li key={point.text} className="min-w-0">
            <p className="text-sm leading-relaxed">{point.text}</p>
            <p className="mt-1 break-words text-xs text-muted-foreground">
              From:{" "}
              {point.fact_ids
                .flatMap((id) => byId.get(id) ?? [])
                .map(citeFact)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      <p className="text-[11px] leading-snug text-muted-foreground">
        Written by Claude from the figures on the page of the admin who asked,
        at that time. They are shown under each line. Lines whose numbers did
        not match a figure were removed ({formatInt(brief.dropped)} removed).
        Comparisons in words, such as &ldquo;the top provider&rdquo;, are not
        checked.
      </p>
    </div>
  );
}
