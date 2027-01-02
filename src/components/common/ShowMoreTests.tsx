import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * A listing starts with its first tests and adds more on request. Every card
 * at once put 2 to 3 MB of HTML on the longest pages (184 cards on
 * /at-home-tests) and blocked a mid-range phone for about 4 seconds. The
 * sitemap still names every test page.
 */
export const FIRST_TESTS = 24;
const MORE_TESTS = 24;

/** How many tests to show. A new `list` name starts again from the first. */
export function useShownTests(list: string, first = FIRST_TESTS) {
  const [state, setState] = useState({ list, count: first });
  const shown = state.list === list ? state.count : first;
  return {
    shown,
    showMore: () => setState({ list, count: shown + MORE_TESTS }),
  };
}

export function ShowMoreTests({
  shown,
  total,
  controls,
  onMore,
  className = "text-slate-600",
  noun = "test",
}: {
  shown: number;
  total: number;
  /** The id of the element that holds the tests. */
  controls: string;
  onMore: () => void;
  className?: string;
  /** What one entry is called. */
  noun?: string;
}) {
  if (total <= shown) return null;
  const more = Math.min(MORE_TESTS, total - shown);
  return (
    <div className="mt-8 flex flex-col items-center gap-3">
      <p className={`text-sm ${className}`} aria-live="polite">
        Showing {shown} of {total} {noun}s
      </p>
      <Button
        type="button"
        variant="outline"
        aria-controls={controls}
        onClick={onMore}
      >
        Show {more} more {more === 1 ? noun : `${noun}s`}
      </Button>
    </div>
  );
}
