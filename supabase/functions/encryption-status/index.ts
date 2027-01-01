import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { allRows } from "../_shared/all-rows.ts";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { loadEncryptionKey } from "../_shared/encryption-key.ts";
import { SENSITIVE_USER_PROFILE_FIELDS } from "../_shared/sensitive-profile-fields.ts";

// Encryption parameters — must match encrypt-sensitive-data exactly.
const ALGORITHM = "AES-GCM";
const KEY_LENGTH = 256;
const IV_LENGTH = 12;
const SALT_LENGTH = 16;
const ITERATIONS = 100000;

async function deriveKey(
  password: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations: ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: ALGORITHM, length: KEY_LENGTH },
    false,
    ["encrypt", "decrypt"],
  );
}

async function decryptField(
  encryptedText: string,
  secret: string,
): Promise<string> {
  if (!encryptedText.startsWith("enc:")) return encryptedText;
  const decoder = new TextDecoder();
  const binaryStr = atob(encryptedText.slice(4));
  const combined = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++)
    combined[i] = binaryStr.charCodeAt(i);
  const salt = combined.slice(0, SALT_LENGTH);
  const iv = combined.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const ciphertext = combined.slice(SALT_LENGTH + IV_LENGTH);
  const key = await deriveKey(secret, salt);
  const plaintext = await crypto.subtle.decrypt(
    { name: ALGORITHM, iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer,
  );
  // We discard the actual plaintext — we only care that decryption succeeded.
  decoder.decode(plaintext);
  return "ok";
}

async function fingerprint(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .slice(0, 4)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "encryption-status",
      async (req) => {
        try {
          const authHeader = req.headers.get("Authorization");
          if (!authHeader) {
            return new Response(
              JSON.stringify({ error: "Authorization header required" }),
              {
                status: 401,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
          const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
          const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

          const userClient = createClient(supabaseUrl, supabaseAnonKey, {
            global: { headers: { Authorization: authHeader } },
          });

          const { data: userData, error: userErr } =
            await userClient.auth.getUser();
          if (userErr || !userData?.user) {
            return new Response(JSON.stringify({ error: "Unauthorized" }), {
              status: 401,
              headers: { "Content-Type": "application/json" },
            });
          }

          const { data: isAdmin, error: roleErr } = await userClient.rpc(
            "has_role",
            {
              _user_id: userData.user.id,
              _role: "admin",
            },
          );
          if (roleErr || !isAdmin) {
            return new Response(
              JSON.stringify({ error: "Admin role required" }),
              {
                status: 403,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          // Service-role client for the audit (bypasses RLS — needed to count across users).
          const admin = createClient(supabaseUrl, serviceRoleKey);

          // ---- Secret inspection ----
          // Environment first, then Vault through get_encryption_key().
          const resolvedKey = await loadEncryptionKey();
          const encryptionKey = resolvedKey?.key ?? null;

          const secrets = {
            encryption_key_present: !!encryptionKey,
            key_source: resolvedKey?.source ?? null,
            active_key_fingerprint: encryptionKey
              ? await fingerprint(encryptionKey)
              : null,
          };

          // ---- PII audit on user_profiles ----
          // Every row, a page at a time: one read stops at 1,000, and "safe to
          // rotate" worked out from a part of the table would lose the rest.
          const profiles = await allRows<Record<string, unknown>>((from, to) =>
            admin
              .from("user_profiles")
              .select(`id, ${SENSITIVE_USER_PROFILE_FIELDS.join(", ")}`)
              .order("id")
              .range(from, to),
          );

          const totalRows = profiles.length;
          const piiAudit = SENSITIVE_USER_PROFILE_FIELDS.map((column) => {
            let encrypted = 0;
            let plaintext = 0;
            let nulls = 0;
            for (const row of profiles) {
              const v = row[column];
              if (v === null || v === undefined || v === "") {
                nulls++;
              } else if (typeof v === "string" && v.startsWith("enc:")) {
                encrypted++;
              } else {
                plaintext++;
              }
            }
            return {
              table: "user_profiles",
              column,
              total_rows: totalRows,
              encrypted_rows: encrypted,
              plaintext_rows: plaintext,
              null_rows: nulls,
            };
          });

          // ---- Decryption probe ----
          const decryption_probe: {
            attempted: boolean;
            sample_table: string | null;
            sample_column: string | null;
            success: boolean;
            error: string | null;
          } = {
            attempted: false,
            sample_table: null,
            sample_column: null,
            success: false,
            error: null,
          };

          if (encryptionKey) {
            let sampleCipher: string | null = null;
            let sampleColumn: string | null = null;
            for (const row of profiles) {
              for (const col of SENSITIVE_USER_PROFILE_FIELDS) {
                const v = row[col];
                if (typeof v === "string" && v.startsWith("enc:")) {
                  sampleCipher = v;
                  sampleColumn = col;
                  break;
                }
              }
              if (sampleCipher) break;
            }
            if (sampleCipher && sampleColumn) {
              decryption_probe.attempted = true;
              decryption_probe.sample_table = "user_profiles";
              decryption_probe.sample_column = sampleColumn;
              try {
                await decryptField(sampleCipher, encryptionKey);
                decryption_probe.success = true;
              } catch (e) {
                decryption_probe.success = false;
                console.error("encryption-status: the probe failed", e);
                decryption_probe.error =
                  "The active key could not read the stored value.";
              }
            }
          }

          // ---- Rotation safety verdict ----
          const totalEncrypted = piiAudit.reduce(
            (sum, c) => sum + c.encrypted_rows,
            0,
          );
          const totalPlaintext = piiAudit.reduce(
            (sum, c) => sum + c.plaintext_rows,
            0,
          );

          let rotation_safety: "safe" | "data_at_risk" | "edge_function_broken";
          let verdict_reason: string;

          if (!encryptionKey) {
            rotation_safety = "edge_function_broken";
            verdict_reason =
              "No encryption key is set in the function secrets or in Vault. The encrypt-sensitive-data edge function will fail on every call until one is added.";
          } else if (totalEncrypted === 0) {
            rotation_safety = "safe";
            verdict_reason =
              "No encrypted PII exists in the database. You can rotate to a freshly generated random key with zero data loss.";
          } else if (decryption_probe.attempted && !decryption_probe.success) {
            rotation_safety = "data_at_risk";
            verdict_reason = `${totalEncrypted} encrypted value(s) exist but the active encryption key cannot decrypt them. Restore the original key before rotating, or this data becomes unreadable.`;
          } else {
            rotation_safety = "data_at_risk";
            verdict_reason = `${totalEncrypted} encrypted value(s) exist. The active key reads the one that was tried. Rotating the key will make this data unreadable unless you decrypt and re-encrypt first.`;
          }

          // Plaintext leakage warning (sensitive fields stored unencrypted)
          const plaintext_warning =
            totalPlaintext > 0
              ? `${totalPlaintext} sensitive value(s) are stored as plaintext, violating the validate_encrypted_fields trigger expectation.`
              : null;

          return new Response(
            JSON.stringify({
              secrets,
              pii_audit: piiAudit,
              // Always empty: a field that is not a column fails the read above.
              // Kept so a Crux Control page loaded before 30/12/2026 still renders.
              declared_but_missing_in_schema: [],
              decryption_probe,
              totals: {
                encrypted_rows: totalEncrypted,
                plaintext_rows: totalPlaintext,
                profiles_total: totalRows,
              },
              rotation_safety,
              verdict_reason,
              plaintext_warning,
              generated_at: new Date().toISOString(),
            }),
            { headers: { "Content-Type": "application/json" } },
          );
        } catch (error) {
          console.error("encryption-status error:", error);
          return new Response(
            JSON.stringify({ error: "Encryption status check failed" }),
            {
              status: 500,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      },
      "admins",
    ),
  ),
);
