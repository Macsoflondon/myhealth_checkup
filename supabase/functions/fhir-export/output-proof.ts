// Database job rows are owner-writable, so only server-proven output is trusted.
// Canonical JSON survives PostgreSQL jsonb key ordering. The existing server-only
// service key signs a domain-separated payload; no new credential is required.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

async function signingKey(secret: string): Promise<CryptoKey> {
  if (!secret) throw new Error("Export signing unavailable");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function payload(
  jobId: string,
  userId: string,
  expiresAt: string,
  output: unknown,
) {
  // Normalise database timestamp formatting without weakening expiry binding.
  const expiry = new Date(expiresAt).toISOString();
  return new TextEncoder().encode(
    canonicalJson(["mhc:fhir-export:v1", jobId, userId, expiry, output]),
  );
}

export async function signExportOutput(
  jobId: string,
  userId: string,
  expiresAt: string,
  output: unknown,
  secret: string,
): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    payload(jobId, userId, expiresAt, output),
  );
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyExportOutput(
  jobId: string,
  userId: string,
  expiresAt: string,
  output: unknown,
  secret: string,
): Promise<boolean> {
  if (!output || typeof output !== "object" || Array.isArray(output))
    return false;
  const { proof, ...unsigned } = output as Record<string, unknown>;
  if (typeof proof !== "string" || !/^[a-f0-9]{64}$/.test(proof)) return false;
  try {
    const bytes = Uint8Array.from(proof.match(/../g) ?? [], (hex) =>
      parseInt(hex, 16),
    );
    return await crypto.subtle.verify(
      "HMAC",
      await signingKey(secret),
      bytes,
      payload(jobId, userId, expiresAt, unsigned),
    );
  } catch {
    return false;
  }
}
