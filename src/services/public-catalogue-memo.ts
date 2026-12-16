/** Bounded isolate-local cache: public catalogue DTOs only, never sessions or health records. */
export const PUBLIC_CATALOGUE_TTL_MS = 5 * 60 * 1000;

export function createPublicCatalogueMemo() {
  const entries = new Map<
    string,
    { expires: number; value: Promise<unknown> }
  >();
  return async function read<T>(
    key: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const now = Date.now();
    const hit = entries.get(key);
    if (hit && hit.expires > now) return hit.value as Promise<T>;
    entries.delete(key);
    if (entries.size >= 100) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    const value = load();
    entries.set(key, { expires: now + PUBLIC_CATALOGUE_TTL_MS, value });
    try {
      return await value;
    } catch (error) {
      if (entries.get(key)?.value === value) entries.delete(key);
      throw error;
    }
  };
}

/** The part of the Workers Cache API the shared tier uses. */
export interface SharedCatalogueCache {
  match(url: string): Promise<Response | undefined>;
  put(url: string, response: Response): Promise<void>;
}

const SHARED_CACHE_NAME = "public-catalogue-v1";
const SHARED_KEY_ORIGIN = "https://public-catalogue.invalid/";

async function sharedKeyUrl(key: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  const hex = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return SHARED_KEY_ORIGIN + hex;
}

const isEmptyValue = (value: unknown): boolean =>
  value == null ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === "object" && Object.keys(value as object).length === 0);

/**
 * Second tier behind the isolate memo: the hosting edge cache, shared by every
 * isolate in a data centre for five minutes. A new isolate starts with an
 * empty memo, so without this tier it repeats every catalogue read.
 * JSON-safe public DTOs only. Any cache failure falls back to the loader, and
 * an empty result is never stored, so an outage is not held for five minutes.
 */
export async function readThroughSharedCache<T>(
  cache: SharedCatalogueCache | null,
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  if (!cache) return load();
  let url: string;
  try {
    url = await sharedKeyUrl(key);
    const hit = await cache.match(url);
    if (hit) return (await hit.json()) as T;
  } catch {
    return load();
  }
  const value = await load();
  if (!isEmptyValue(value)) {
    try {
      await cache.put(
        url,
        new Response(JSON.stringify(value), {
          headers: {
            "content-type": "application/json",
            "cache-control": `public, max-age=${PUBLIC_CATALOGUE_TTL_MS / 1000}`,
          },
        }),
      );
    } catch {
      // A failed store only costs the next isolate one more read.
    }
  }
  return value;
}

let sharedCache: Promise<SharedCatalogueCache | null> | undefined;
function openSharedCache(): Promise<SharedCatalogueCache | null> {
  sharedCache ??= (async () => {
    try {
      const storage = (globalThis as { caches?: CacheStorage }).caches;
      if (!storage || typeof storage.open !== "function") return null;
      return (await storage.open(SHARED_CACHE_NAME)) as SharedCatalogueCache;
    } catch {
      return null;
    }
  })();
  return sharedCache;
}

const readMemo = createPublicCatalogueMemo();
export function publicCatalogueRead<T>(
  key: string,
  load: () => Promise<T>,
  options: { shared?: boolean } = {},
): Promise<T> {
  // Browser QueryClient remains the cache owner; no cross-session browser memo.
  if (!import.meta.env.SSR) return load();
  if (!options.shared) return readMemo(key, load);
  return readMemo(key, async () =>
    readThroughSharedCache(await openSharedCache(), key, load),
  );
}
