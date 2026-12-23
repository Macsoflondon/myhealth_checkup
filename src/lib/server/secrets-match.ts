const encoder = new TextEncoder();

/**
 * Compares a caller-supplied secret with the expected one in constant time.
 * Both values are hashed first, so neither the position of the first
 * difference nor the expected length can be learned from response timing.
 */
export async function secretsMatch(
  provided: string,
  expected: string,
): Promise<boolean> {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
