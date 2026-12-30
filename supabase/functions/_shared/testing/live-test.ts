/**
 * A test that calls a deployed function over the network.
 *
 * It runs only when MHC_LIVE_FUNCTION_TESTS=1. A plain `deno test` reports it
 * as ignored: it neither fails for want of a server nor sends requests, some
 * of them paid, to production by accident (two test files used to fall back
 * to the production address on every run).
 *
 *   MHC_LIVE_FUNCTION_TESTS=1 VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... \
 *     deno test --allow-env --allow-net --allow-read <function>/index.test.ts
 */
const DEFAULT_REQUIRED = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"];

export function liveTestsEnabled(): boolean {
  return Deno.env.get("MHC_LIVE_FUNCTION_TESTS") === "1";
}

/**
 * `requires` names the environment variables the test reads. A live run
 * without one of them fails at once and says which.
 */
export function liveTest(
  name: string,
  fn: () => Promise<void> | void,
  requires: string[] = DEFAULT_REQUIRED,
): void {
  Deno.test({
    name,
    ignore: !liveTestsEnabled(),
    fn: async () => {
      const missing = requires.filter((key) => !Deno.env.get(key));
      if (missing.length > 0)
        throw new Error(`This live test needs ${missing.join(" and ")}.`);
      await fn();
    },
  });
}
