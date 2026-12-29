// Saves the category page for one provider section. The database moves the tests that section
// governs in the same step, and leaves tests with a confirmed page alone.

import {
  adminCorsHeaders,
  adminJson,
  runAdminRpc,
  type AdminRpcDeps,
} from "../_shared/admin-rpc.ts";

const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

export function createHandler(deps: AdminRpcDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS")
      return new Response(null, { headers: adminCorsHeaders });
    if (req.method !== "POST")
      return adminJson({ error: "Use POST." }, 405);

    const authHeader = req.headers.get("Authorization") ?? "";
    const refusal = await deps.verify(authHeader);
    if (refusal) return adminJson({ error: refusal.error }, refusal.status);

    const body: unknown = await req.json().catch(() => null);
    const fields =
      body !== null && typeof body === "object"
        ? (body as Record<string, unknown>)
        : {};
    const provider = text(fields["provider_id"]);
    const section = text(fields["source_section"]);
    const category = text(fields["canonical_category"]);
    if (!provider || !section || !category)
      return adminJson(
        { error: "Choose a provider, a section and a category." },
        400,
      );

    return runAdminRpc(
      deps,
      "resolve-section-mapping",
      authHeader,
      "admin_set_category_rule",
      {
        p_provider_id: provider,
        p_source_section: section,
        p_category: category,
      },
      (data) => ({ ok: true, ...(data as Record<string, unknown>) }),
    );
  };
}
