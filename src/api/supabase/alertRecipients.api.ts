import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { ApiResponse } from "./base";

type Row = Database["public"]["Tables"]["security_alert_recipients"]["Row"];
type Insert =
  Database["public"]["Tables"]["security_alert_recipients"]["Insert"];
type Update =
  Database["public"]["Tables"]["security_alert_recipients"]["Update"];

export type AlertRecipient = Row;
export type AlertRecipientInput = {
  email: string;
  label?: string | null;
  alert_types: string[];
  enabled: boolean;
};

export {
  ALERT_TYPE_OPTIONS,
  DEFAULT_ALERT_TYPES,
  RETIRED_ALERT_LABEL,
  retiredAlertTypes,
} from "@/lib/admin/alert-types";

async function list(): Promise<ApiResponse<AlertRecipient[]>> {
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .select("*")
    .order("enabled", { ascending: false })
    .order("email", { ascending: true });
  return { data: data ?? [], error };
}

async function create(
  input: AlertRecipientInput,
): Promise<ApiResponse<AlertRecipient>> {
  const payload: Insert = {
    email: input.email.trim().toLowerCase(),
    label: input.label?.trim() || null,
    alert_types: input.alert_types,
    enabled: input.enabled,
  };
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .insert(payload)
    .select()
    .single();
  await logChange(
    "create",
    null,
    payload as unknown as Record<string, unknown>,
    error,
  );
  return { data, error };
}

async function update(
  id: string,
  patch: AlertRecipientInput,
): Promise<ApiResponse<AlertRecipient>> {
  const payload: Update = {
    email: patch.email.trim().toLowerCase(),
    label: patch.label?.trim() || null,
    alert_types: patch.alert_types,
    enabled: patch.enabled,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .update(payload)
    .eq("id", id)
    .select()
    .single();
  await logChange(
    "update",
    id,
    payload as unknown as Record<string, unknown>,
    error,
  );
  return { data, error };
}

async function remove(id: string, email: string): Promise<ApiResponse<null>> {
  const { error } = await supabase
    .from("security_alert_recipients")
    .delete()
    .eq("id", id);
  await logChange("delete", id, { email }, error);
  return { data: null, error };
}

async function toggle(
  id: string,
  enabled: boolean,
): Promise<ApiResponse<AlertRecipient>> {
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .update({ enabled, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  await logChange("toggle", id, { enabled }, error);
  return { data, error };
}

async function logChange(
  action: string,
  resourceId: string | null,
  value: Record<string, unknown>,
  failure: { message: string } | null,
): Promise<void> {
  const { data: user } = await supabase.auth.getUser();
  const { error } = await supabase.from("admin_activity_log").insert([
    {
      admin_user_id: user.user?.id ?? null,
      action: `alert_recipient_${action}`,
      resource_type: "security_alert_recipients",
      resource_id: resourceId,
      resource_name: (value.email as string) ?? null,
      new_value: value as never,
      // The change log said OK for a change the database had refused.
      success: failure === null,
      error_message: failure?.message ?? null,
    },
  ]);
  if (error) console.error("change log not written:", error.message);
}

export const alertRecipientsApi = { list, create, update, remove, toggle };
