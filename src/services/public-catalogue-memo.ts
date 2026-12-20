/** Bounded isolate-local cache: public catalogue DTOs only, never sessions or health records. */
export const PUBLIC_CATALOGUE_TTL_MS = 5 * 60 * 1000;

/**
 * Running totals for the Server-Timing header: numbers only, no request data.
 * Concurrent requests share them, so a reading is exact only for a lone visit.
 */
const stats = { memoHits: 0, sharedHits: 0, sourceReads: 0, sourceMs: 0 };
export const catalogueReadStats = (): Readonly<typeof stats> => ({ ...stats });

/**
 * Holds finished values only. A pending read belongs to the request that
 * started it: when that visitor leaves, the hosting runtime never settles it
 * for anyone else, so a second request waiting on it would hang. Two requests
 * that arrive together therefore each read once.
 */
export function createPublicCatalogueMemo() {
  const entries = new Map<string, { expires: number; value: unknown }>();
  return async function read<T>(
    key: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const now = Date.now();
    const hit = entries.get(key);
    if (hit && hit.expires > now) {
      stats.memoHits += 1;
      return hit.value as T;
    }
    entries.delete(key);
    const value = await load();
    if (entries.size >= 100 && !entries.has(key)) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    entries.set(key, { expires: now + PUBLIC_CATALOGUE_TTL_MS, value });
    return value;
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
  const timedLoad = async (): Promise<T> => {
    const started = Date.now();
    try {
      return await load();
    } finally {
      stats.sourceReads += 1;
      stats.sourceMs += Date.now() - started;
    }
  };
  if (!cache) return timedLoad();
  let url: string;
  try {
    url = await sharedKeyUrl(key);
    const hit = await cache.match(url);
    if (hit) {
      const value = (await hit.json()) as T;
      stats.sharedHits += 1;
      return value;
    }
  } catch {
    return timedLoad();
  }
  const value = await timedLoad();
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

// The opened cache itself, never the pending open: see the memo above.
let sharedCache: SharedCatalogueCache | null | undefined;
async function openSharedCache(): Promise<SharedCatalogueCache | null> {
  if (sharedCache !== undefined) return sharedCache;
  try {
    const storage = (globalThis as { caches?: CacheStorage }).caches;
    if (!storage || typeof storage.open !== "function") {
      sharedCache = null;
      return null;
    }
    const opened = (await storage.open(
      SHARED_CACHE_NAME,
    )) as SharedCatalogueCache;
    sharedCache = opened;
    return opened;
  } catch {
    return null;
  }
}

const readMemo = createPublicCatalogueMemo();
export function publicCatalogueRead<T>(
  key: string,
  load: () => Promise<T>,
  options: { shared?: boolean } = {},
): Promise<T> {
  // Browser QueryClient remains the cache owner; no cross-session browser memo.
  if (!import.meta.env.SSR) return load();
  if (!options.shared)
    return readMemo(key, () => readThroughSharedCache(null, key, load));
  return readMemo(key, async () =>
    readThroughSharedCache(await openSharedCache(), key, load),
  );
}
