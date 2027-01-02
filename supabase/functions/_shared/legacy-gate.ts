// One switch for the 14 kept old price functions. The mhc-* syncs own prices
// now, and a single call to an old scraper could write a wrong price over the
// live catalogue or hide a provider. The functions stay in the repository and
// stay off: each asks this first, before it checks who is calling, reads the
// body or sends anything. To run one, set the edge function secret
// LEGACY_SCRAPERS to "on", and remove it again afterwards.
//
// Guard: _shared/legacy-gate.test.ts.

export const LEGACY_SWITCH = "LEGACY_SCRAPERS";

/** The refusal to answer with, or null when the owner has switched them on. */
export function legacyGate(): Response | null {
  if (Deno.env.get(LEGACY_SWITCH) === "on") return null;
  return new Response(
    JSON.stringify({
      error:
        "This old price function is kept for reference and is switched off, because the live price syncs own prices.",
    }),
    {
      status: 409,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json",
      },
    },
  );
}
