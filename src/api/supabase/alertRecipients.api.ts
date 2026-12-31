import { toReadError, toWriteError } from "@/lib/admin/read-error";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { ApiResponse } from "./base";

type Row = Database["public"]["Tables"]["security_alert_recipients"]["Row"];
type Insert =
  Database["public"]["Tables"]["security_alert_recipients"]["Insert"];
type Update =
  Database["public"]["Tables"]["security_alert_recipients"]["Update"];

export type AlertRecipient = Row;
type AlertRecipientInput = {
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

/** An address that may receive alerts, and whether it is a recipient now. */
export interface AllowedAddress {
  email: string;
  in_use: boolean;
}

/**
 * The addresses the database accepts as recipients. The list is changed by a
 * migration only: no screen and no session can add to it.
 */
async function allowedAddresses(): Promise<ApiResponse<AllowedAddress[]>> {
  const { data, error } = await supabase.rpc("admin_alert_recipient_addresses");
  return { data: data ?? [], error: error && toReadError(error) };
}

async function list(): Promise<ApiResponse<AlertRecipient[]>> {
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .select("*")
    .order("enabled", { ascending: false })
    .order("email", { ascending: true });
  return { data: data ?? [], error: error && toReadError(error) };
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
  if (error) await logRefusedChange("insert", null, payload, error);
  return { data, error: error && toWriteError(error) };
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
  };
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .update(payload)
    .eq("id", id)
    .select()
    .single();
  if (error) await logRefusedChange("update", id, payload, error);
  return { data, error: error && toWriteError(error) };
}

async function remove(id: string, email: string): Promise<ApiResponse<null>> {
  const { error } = await supabase
    .from("security_alert_recipients")
    .delete()
    .eq("id", id);
  if (error) await logRefusedChange("delete", id, { email }, error);
  return { data: null, error: error && toWriteError(error) };
}

async function toggle(
  id: string,
  enabled: boolean,
): Promise<ApiResponse<AlertRecipient>> {
  const { data, error } = await supabase
    .from("security_alert_recipients")
    .update({ enabled })
    .eq("id", id)
    .select()
    .single();
  if (error) await logRefusedChange("update", id, { enabled }, error);
  return { data, error: error && toWriteError(error) };
}

/**
 * The database writes the change log row for every change that happens
 * (trigger security_alert_recipients_log_change), in the same transaction and
 * under the same action names. A refused change never reaches that trigger,
 * so the attempt is recorded here. The database stamps the signed-in admin.
 */
async function logRefusedChange(
  operation: "insert" | "update" | "delete",
  resourceId: string | null,
  value: Record<string, unknown>,
  failure: { message: string },
): Promise<void> {
  const { error } = await supabase.from("admin_activity_log").insert([
    {
      action: `alert_recipient_${operation}`,
      resource_type: "security_alert_recipients",
      resource_id: resourceId,
      resource_name: typeof value.email === "string" ? value.email : null,
      new_value: value as never,
      success: false,
      error_message: failure.message,
    },
  ]);
  if (error) console.error("change log not written:", error.message);
}

export const alertRecipientsApi = {
  list,
  allowedAddresses,
  create,
  update,
  remove,
  toggle,
};
