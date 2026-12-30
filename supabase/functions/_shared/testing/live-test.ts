/**
 * A test that calls the deployed function over the network.
 *
 * It runs only when MHC_LIVE_FUNCTION_TESTS=1 and the project address and
 * public key are set (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY).
 * A plain `deno test` reports it as ignored: it neither fails for want of a
 * server nor sends requests, some of them paid, to production by accident.
 *
 *   MHC_LIVE_FUNCTION_TESTS=1 VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... \
 *     deno test --allow-env --allow-net --allow-read <function>/index.test.ts
 */
export function liveTestsEnabled(): boolean {
  return (
    Deno.env.get("MHC_LIVE_FUNCTION_TESTS") === "1" &&
    Boolean(Deno.env.get("VITE_SUPABASE_URL")) &&
    Boolean(Deno.env.get("VITE_SUPABASE_PUBLISHABLE_KEY"))
  );
}

export function liveTest(name: string, fn: () => Promise<void> | void): void {
  Deno.test({ name, ignore: !liveTestsEnabled(), fn });
}
