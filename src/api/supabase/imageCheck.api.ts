/** The latest run of verify-provider-images, from provider_image_audit. */
import { supabase } from "@/integrations/supabase/client";
import { toReadError } from "@/lib/admin/read-error";

export interface ImageProblem {
  id: string;
  provider_id: string;
  test_name: string | null;
  image_url: string | null;
  status: string;
  issue: string | null;
}

export interface ImageCheck {
  /** Null when no check has run yet. */
  checkedAt: string | null;
  providers: { providerId: string; total: number; ok: number }[];
  /** Every picture that is not fine. */
  problems: ImageProblem[];
}

export async function fetchImageCheck(): Promise<ImageCheck> {
  const { data: newest, error } = await supabase
    .from("provider_image_audit")
    .select("run_id, checked_at")
    .order("checked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw toReadError(error);
  if (!newest) return { checkedAt: null, providers: [], problems: [] };

  const [totals, problems] = await Promise.all([
    supabase
      .from("provider_image_audit_latest")
      .select("provider_id, total, ok"),
    supabase
      .from("provider_image_audit")
      .select("id, provider_id, test_name, image_url, status, issue")
      .eq("run_id", newest.run_id)
      .neq("status", "ok")
      .order("provider_id")
      .order("test_name")
      .limit(1000),
  ]);
  if (totals.error) throw toReadError(totals.error);
  if (problems.error) throw toReadError(problems.error);

  // The view has a row for each provider and category.
  const providers = new Map<string, { total: number; ok: number }>();
  for (const row of totals.data ?? []) {
    const id = row.provider_id ?? "unknown";
    const sum = providers.get(id) ?? { total: 0, ok: 0 };
    providers.set(id, {
      total: sum.total + (row.total ?? 0),
      ok: sum.ok + (row.ok ?? 0),
    });
  }
  return {
    checkedAt: newest.checked_at,
    providers: [...providers].map(([providerId, sum]) => ({
      providerId,
      ...sum,
    })),
    problems: problems.data ?? [],
  };
}
