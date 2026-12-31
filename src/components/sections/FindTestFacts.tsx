import { cn } from "@/lib/utils";

/**
 * What a visitor can check about the test finder at /find-test. The questions
 * branch, so their number depends on the answers, and nobody has measured how
 * long it takes: no page gives a number or a time. Guard:
 * src/lib/ci/__tests__/find-test-claims.test.ts.
 */
const FIND_TEST_FACTS = ["No account needed", "Free to use"] as const;

/** The one line shown beside each button that opens the finder. */
export function FindTestFacts({ className }: { className?: string }) {
  return (
    <ul
      data-testid="find-test-facts"
      className={cn(
        "m-0 flex list-none flex-wrap items-center justify-center gap-x-3 gap-y-1 p-0 text-xs 2xl:text-sm",
        className,
      )}
    >
      {FIND_TEST_FACTS.map((fact) => (
        <li key={fact}>{fact}</li>
      ))}
    </ul>
  );
}
