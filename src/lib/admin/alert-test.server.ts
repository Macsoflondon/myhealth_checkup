export interface TestAlertResult {
  ok: boolean;
  /** How many addresses the test was sent to (0 or 1). */
  sent: number;
  message: string;
}

/** What the sender's answer means for the admin who pressed the button. */
export function testAlertResult(
  status: number,
  body: unknown,
  email: string,
): TestAlertResult {
  const answer =
    body !== null && typeof body === "object"
      ? (body as Record<string, unknown>)
      : {};
  const sent = typeof answer["sent"] === "number" ? answer["sent"] : 0;
  if (status === 200 && sent > 0)
    return {
      ok: true,
      sent,
      message:
        answer["from_test_address"] === true
          ? `The email service accepted the test for ${email}. It left from Resend's test address.`
          : `The email service accepted the test for ${email}.`,
    };
  const reason =
    typeof answer["error"] === "string"
      ? answer["error"]
      : `The alert sender answered ${status}.`;
  return { ok: false, sent: 0, message: `The test was not sent. ${reason}` };
}

/**
 * Sends a test alert to one recipient through security-alert-notify with the
 * service role, and records the test in admin_activity_log. The caller has
 * already been checked for the admin role and a two-step sign-in.
 */
export async function sendTestAlert(
  recipientId: string,
  adminUserId: string,
): Promise<TestAlertResult> {
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  const url = process.env["SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceKey)
    return {
      ok: false,
      sent: 0,
      message: "Test alerts are not configured on the server.",
    };

  const { data: recipient, error: readError } = await supabaseAdmin
    .from("security_alert_recipients")
    .select("id, email, enabled")
    .eq("id", recipientId)
    .maybeSingle();
  if (readError)
    return { ok: false, sent: 0, message: "The recipient could not be read." };
  if (!recipient)
    return { ok: false, sent: 0, message: "That recipient no longer exists." };

  let result: TestAlertResult;
  if (!recipient.enabled) {
    result = {
      ok: false,
      sent: 0,
      message: "Enable this recipient before sending a test.",
    };
  } else {
    try {
      const response = await fetch(
        `${url}/functions/v1/security-alert-notify`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceKey}`,
          },
          body: JSON.stringify({
            alert_type: "test_alert",
            recipient_id: recipient.id,
            subject: "[MHC] Test alert from Crux Control",
            lines: [
              `Sent from the Alert routing page at ${new Date().toISOString()}.`,
            ],
          }),
          signal: AbortSignal.timeout(20_000),
        },
      );
      result = testAlertResult(
        response.status,
        await response.json().catch(() => null),
        recipient.email,
      );
    } catch {
      result = {
        ok: false,
        sent: 0,
        message: "The alert sender could not be reached.",
      };
    }
  }

  // The audit row is best effort: a failed log write never hides the result.
  try {
    await supabaseAdmin.from("admin_activity_log").insert([
      {
        admin_user_id: adminUserId,
        action: "alert_recipient_test",
        resource_type: "security_alert_recipients",
        resource_id: recipient.id,
        resource_name: recipient.email,
        new_value: { alert_type: "test_alert", sent: result.sent },
        success: result.ok,
        error_message: result.ok ? null : result.message,
      },
    ]);
  } catch {
    console.error("[alert-test] admin_activity_log write failed");
  }
  return result;
}
