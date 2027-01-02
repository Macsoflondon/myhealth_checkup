import { ChevronDown, Loader2 } from "lucide-react";
import { BusyButton } from "@/components/control/busy-button";
import { formatInt } from "@/lib/os/format";

/** How much of a list is on screen, and the way to the rest of it. */
export function OlderButton({
  shown,
  total,
  noun,
  hasOlder,
  loading,
  onOlder,
}: {
  shown: number;
  total: number;
  /** What the rows are, for example "rows" or "alerts". */
  noun: string;
  hasOlder: boolean;
  loading: boolean;
  onOlder: () => void;
}) {
  if (!hasOlder) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <BusyButton
        variant="outline"
        size="sm"
        className="h-10"
        busy={loading}
        onClick={onOlder}
      >
        {loading ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <ChevronDown aria-hidden />
        )}
        Show older {noun}
      </BusyButton>
      <span className="text-xs text-muted-foreground">
        The newest {formatInt(shown)} of {formatInt(Math.max(total, shown))} are
        listed.
      </span>
    </div>
  );
}
