import { withAdminCors } from "../_shared/admin-cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.51.0";
import { withInvocationLog } from "../_shared/invocation-log.ts";
import { loadEncryptionKey } from "../_shared/encryption-key.ts";
import { SENSITIVE_USER_PROFILE_FIELDS } from "../_shared/sensitive-profile-fields.ts";

// Encryption configuration
const ALGORITHM = "AES-GCM";
const KEY_LENGTH = 256;
const IV_LENGTH = 12;
const SALT_LENGTH = 16;
const ITERATIONS = 100000;

/**
 * The encryption key: the ENCRYPTION_KEY function secret, else the Vault
 * secret read through get_encryption_key() as the service role. It is never
 * sent to the client, and a VITE_-prefixed name is never read.
 */
async function getEncryptionSecret(): Promise<string> {
  const resolved = await loadEncryptionKey();
  if (!resolved) throw new Error("Encryption key is not configured");
  return resolved.key;
}

/**
 * Derives a cryptographic key from a password using PBKDF2
 */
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

/**
 * Encrypts a string value using AES-GCM
 * Returns base64 encoded string: enc:salt+iv+ciphertext
 */
async function encryptField(plaintext: string): Promise<string> {
  if (!plaintext) return plaintext;

  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));

  const key = await deriveKey(await getEncryptionSecret(), salt);

  const ciphertext = await crypto.subtle.encrypt(
    { name: ALGORITHM, iv: iv.buffer as ArrayBuffer },
    key,
    encoder.encode(plaintext),
  );

  // Combine salt + iv + ciphertext and encode as base64
  const ciphertextArray = new Uint8Array(ciphertext);
  const combined = new Uint8Array(
    salt.length + iv.length + ciphertextArray.length,
  );
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(ciphertextArray, salt.length + iv.length);

  // Use standard btoa for base64 encoding
  const binaryStr = Array.from(combined)
    .map((b) => String.fromCharCode(b))
    .join("");
  return "enc:" + btoa(binaryStr);
}

/**
 * Decrypts an AES-GCM encrypted string
 * Expects base64 encoded string: enc:salt+iv+ciphertext
 */
async function decryptField(encryptedText: string): Promise<string> {
  if (!encryptedText) return encryptedText;

  // Check if the value is actually encrypted
  if (!encryptedText.startsWith("enc:")) {
    return encryptedText; // Return as-is if not encrypted
  }

  const decoder = new TextDecoder();
  const binaryStr = atob(encryptedText.slice(4));
  const combined = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    combined[i] = binaryStr.charCodeAt(i);
  }

  const salt = combined.slice(0, SALT_LENGTH);
  const iv = combined.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const ciphertext = combined.slice(SALT_LENGTH + IV_LENGTH);

  const key = await deriveKey(await getEncryptionSecret(), salt);

  const plaintext = await crypto.subtle.decrypt(
    { name: ALGORITHM, iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer,
  );

  return decoder.decode(plaintext);
}

/** Every field this function encrypts when the caller names none. */
const SENSITIVE_FIELDS: readonly string[] = SENSITIVE_USER_PROFILE_FIELDS;

Deno.serve(
  withAdminCors(
    withInvocationLog(
      "encrypt-sensitive-data",
      async (req) => {
        try {
          // Verify authentication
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

          // Create client with user's JWT to verify authentication
          const supabase = createClient(supabaseUrl, supabaseAnonKey, {
            global: { headers: { Authorization: authHeader } },
          });

          // Verify the user is authenticated
          const {
            data: { user },
            error: authError,
          } = await supabase.auth.getUser();
          if (authError || !user) {
            console.error("Auth error:", authError);
            return new Response(JSON.stringify({ error: "Unauthorized" }), {
              status: 401,
              headers: { "Content-Type": "application/json" },
            });
          }

          const body = await req.json();
          const { action, data, fields } = body;

          if (
            !action ||
            !["encrypt", "decrypt", "encryptFields", "decryptFields"].includes(
              action,
            )
          ) {
            return new Response(
              JSON.stringify({
                error:
                  "Invalid action. Must be one of: encrypt, decrypt, encryptFields, decryptFields",
              }),
              {
                status: 400,
                headers: { "Content-Type": "application/json" },
              },
            );
          }

          // For decrypt actions we must prove the caller owns the ciphertext.
          // The set of ciphertexts the signed-in user may decrypt is what their
          // own user_profiles row holds. Anything else is refused, so this
          // endpoint cannot decrypt a stolen value for someone else.
          let allowedCiphertexts: Set<string> | null = null;
          if (action === "decrypt" || action === "decryptFields") {
            const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
            const admin = createClient(supabaseUrl, serviceKey, {
              auth: { persistSession: false },
            });
            allowedCiphertexts = new Set<string>();

            const { data: profileRows, error: profileError } = await admin
              .from("user_profiles")
              .select(SENSITIVE_USER_PROFILE_FIELDS.join(","))
              .eq("user_id", user.id);
            // A failed read is not "owns nothing": that returned every stored
            // value as empty, and a later save could then write the blanks back.
            if (profileError) {
              console.error(
                "encrypt-sensitive-data: the ownership read failed",
                profileError.message,
              );
              return new Response(
                JSON.stringify({
                  error:
                    "Could not check who owns this data. Nothing was read.",
                }),
                {
                  status: 500,
                  headers: { "Content-Type": "application/json" },
                },
              );
            }
            for (const row of (profileRows ?? []) as unknown as Array<
              Record<string, unknown>
            >) {
              for (const f of SENSITIVE_USER_PROFILE_FIELDS) {
                const v = row?.[f];
                if (typeof v === "string" && v.startsWith("enc:"))
                  allowedCiphertexts.add(v);
              }
            }
          }

          const isOwned = (v: unknown): v is string =>
            typeof v === "string" &&
            (!v.startsWith("enc:") || (allowedCiphertexts?.has(v) ?? false));

          let result: unknown;

          switch (action) {
            case "encrypt":
              if (typeof data !== "string") {
                return new Response(
                  JSON.stringify({
                    error: "Data must be a string for encrypt action",
                  }),
                  {
                    status: 400,
                    headers: { "Content-Type": "application/json" },
                  },
                );
              }
              result = await encryptField(data);
              break;

            case "decrypt":
              if (typeof data !== "string") {
                return new Response(
                  JSON.stringify({
                    error: "Data must be a string for decrypt action",
                  }),
                  {
                    status: 400,
                    headers: { "Content-Type": "application/json" },
                  },
                );
              }
              if (data.startsWith("enc:") && !allowedCiphertexts!.has(data)) {
                return new Response(
                  JSON.stringify({
                    error:
                      "Forbidden: ciphertext is not owned by the authenticated user",
                  }),
                  {
                    status: 403,
                    headers: { "Content-Type": "application/json" },
                  },
                );
              }
              result = await decryptField(data);
              break;

            case "encryptFields": {
              if (typeof data !== "object" || data === null) {
                return new Response(
                  JSON.stringify({
                    error: "Data must be an object for encryptFields action",
                  }),
                  {
                    status: 400,
                    headers: { "Content-Type": "application/json" },
                  },
                );
              }
              const fieldsToEncrypt = fields || SENSITIVE_FIELDS;
              const encrypted: Record<string, unknown> = { ...data };
              for (const field of fieldsToEncrypt) {
                if (
                  field in encrypted &&
                  encrypted[field] !== null &&
                  encrypted[field] !== undefined
                ) {
                  const value = encrypted[field];
                  if (Array.isArray(value)) {
                    encrypted[field] = await encryptField(
                      JSON.stringify(value),
                    );
                  } else if (typeof value === "string") {
                    encrypted[field] = await encryptField(value);
                  }
                }
              }
              result = encrypted;
              break;
            }

            case "decryptFields": {
              if (typeof data !== "object" || data === null) {
                return new Response(
                  JSON.stringify({
                    error: "Data must be an object for decryptFields action",
                  }),
                  {
                    status: 400,
                    headers: { "Content-Type": "application/json" },
                  },
                );
              }
              const fieldsToDecrypt = fields || SENSITIVE_FIELDS;
              const decrypted: Record<string, unknown> = { ...data };
              for (const field of fieldsToDecrypt) {
                if (
                  field in decrypted &&
                  decrypted[field] !== null &&
                  decrypted[field] !== undefined
                ) {
                  const value = decrypted[field];
                  if (typeof value !== "string") continue;
                  if (!isOwned(value)) {
                    // Silently drop blobs the caller doesn't own rather than leak existence.
                    decrypted[field] = null;
                    continue;
                  }
                  const decryptedValue = await decryptField(value);
                  try {
                    const parsed = JSON.parse(decryptedValue);
                    if (Array.isArray(parsed)) {
                      decrypted[field] = parsed;
                      continue;
                    }
                  } catch {
                    // Not JSON, treat as string
                  }
                  decrypted[field] = decryptedValue;
                }
              }
              result = decrypted;
              break;
            }
          }

          console.log(
            `Encryption action '${action}' completed for user ${user.id}`,
          );

          return new Response(JSON.stringify({ success: true, data: result }), {
            headers: { "Content-Type": "application/json" },
          });
        } catch (error) {
          console.error("Encryption service error:", error);
          return new Response(
            JSON.stringify({ error: "Encryption operation failed" }),
            {
              status: 500,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      },
      "visitors",
    ),
  ),
);
