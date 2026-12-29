// Category normaliser, as Crux Control calls it.
//
// preview  lists the tests whose page nobody has confirmed or that are not on the page the rules
//          give (or, with a search, any listed test). It changes nothing.
// apply    confirms the page of the tests the admin ticked, and only those.
//
// This function holds no category rule. admin_category_review() and
// admin_confirm_test_categories() use category_for_test(), the same function the catalogue's own
// trigger uses. Until 29/12/2026 it guessed labels from names and rewrote every test in one press.

import {
  adminCorsHeaders,
  adminJson,
  runAdminRpc,
  type AdminRpcDeps,
} from "../_shared/admin-rpc.ts";

const CONTEXT = "normalize-test-categories";
const MAX_CHANGES = 200;
const MAX_SEARCH = 100;

interface Change {
  id: string;
  from: string | null;
  to: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The ticked tests, or null when the list is not one this function can act on. */
export function readChanges(value: unknown): Change[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CHANGES)
    return null;
  const changes: Change[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) return null;
    const { id, from, to } = entry;
    if (typeof id !== "string" || typeof to !== "string" || !to) return null;
    if (from !== null && typeof from !== "string") return null;
    changes.push({ id, from, to });
  }
  return changes;
}

export function createHandler(deps: AdminRpcDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: adminCorsHeaders });
    if (req.method !== "POST")
      return adminJson({ error: "Use POST." }, 405);

    const authHeader = req.headers.get("Authorization") ?? "";
    const refusal = await deps.verify(authHeader);
    if (refusal) return adminJson({ error: refusal.error }, refusal.status);

    const text = await req.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      return adminJson({ error: "The request is not valid JSON." }, 400);
    }
    if (!isRecord(body))
      return adminJson({ error: "The request is not valid." }, 400);

    // Anything that is not an explicit, confirmed change is a preview.
    const action = body["action"] ?? "preview";
    if (action === "preview") {
      const search = body["search"];
      return runAdminRpc(deps, CONTEXT, authHeader, "admin_category_review", {
        p_search:
          typeof search === "string" ? search.slice(0, MAX_SEARCH) : null,
      });
    }
    if (action !== "apply")
      return adminJson({ error: "Unknown action." }, 400);
    if (body["confirm"] !== true)
      return adminJson({ error: "Confirm the changes first." }, 400);
    const changes = readChanges(body["changes"]);
    if (!changes)
      return adminJson(
        { error: `Choose between 1 and ${MAX_CHANGES} tests.` },
        400,
      );
    return runAdminRpc(
      deps,
      CONTEXT,
      authHeader,
      "admin_confirm_test_categories",
      { p_changes: changes },
    );
  };
}
