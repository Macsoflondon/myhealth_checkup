// Where the field-encryption key comes from: the ENCRYPTION_KEY function
// secret first, then the Vault secret "encryption_key" through
// public.get_encryption_key(), which only the service role may call.
// The key is never logged, returned or stored outside this isolate's memory.
// A VITE_-prefixed name is never read: Vite inlines those into browser code.

export type EncryptionKeySource = "environment" | "vault";
export interface ResolvedEncryptionKey {
  key: string;
  source: EncryptionKeySource;
}

export interface EncryptionKeyDeps {
  env: (name: string) => string | undefined;
  /** Calls get_encryption_key() as the service role. Null when unset or refused. */
  vault: () => Promise<string | null>;
}

export async function resolveEncryptionKey(
  deps: EncryptionKeyDeps,
): Promise<ResolvedEncryptionKey | null> {
  const fromEnv = deps.env("ENCRYPTION_KEY");
  if (fromEnv) return { key: fromEnv, source: "environment" };
  let fromVault: string | null = null;
  try {
    fromVault = await deps.vault();
  } catch {
    fromVault = null;
  }
  return fromVault ? { key: fromVault, source: "vault" } : null;
}

async function vaultKey(): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return null;
  const res = await fetch(`${url}/rest/v1/rpc/get_encryption_key`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  const value: unknown = await res.json();
  return typeof value === "string" && value.length > 0 ? value : null;
}

let cached: ResolvedEncryptionKey | null = null;

/** The key and its source, or null when neither place holds one. */
export async function loadEncryptionKey(): Promise<ResolvedEncryptionKey | null> {
  if (cached) return cached;
  const resolved = await resolveEncryptionKey({
    env: (name) => Deno.env.get(name),
    vault: vaultKey,
  });
  if (resolved) cached = resolved;
  return resolved;
}
