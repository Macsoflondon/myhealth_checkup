import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPublicCatalogueMemo,
  PUBLIC_CATALOGUE_TTL_MS,
  readThroughSharedCache,
  type SharedCatalogueCache,
} from "./public-catalogue-memo";

function fakeCache() {
  const store = new Map<string, string>();
  const cache: SharedCatalogueCache = {
    match: async (url) => {
      const body = store.get(url);
      return body === undefined ? undefined : new Response(body);
    },
    put: async (url, response) => {
      store.set(url, await response.text());
    },
  };
  return { cache, store };
}
afterEach(() => vi.useRealTimers());
describe("public catalogue memo", () => {
  it("keeps finished values only and expires after exactly five minutes", async () => {
    vi.useFakeTimers();
    const read = createPublicCatalogueMemo();
    const load = vi.fn(async () => [{ price: 75 }]);
    // Two requests that arrive together each read: a pending read is never
    // shared, because it dies with the request that started it.
    await Promise.all([read("heart", load), read("heart", load)]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(PUBLIC_CATALOGUE_TTL_MS).toBe(300000);
    vi.advanceTimersByTime(299999);
    await read("heart", load);
    expect(load).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    await read("heart", load);
    expect(load).toHaveBeenCalledTimes(3);
  });
  it("never caches failures or shares different filters", async () => {
    const read = createPublicCatalogueMemo();
    await expect(
      read("thyroid", async () => {
        throw new Error("unavailable");
      }),
    ).rejects.toThrow("unavailable");
    expect(await read("thyroid", async () => [45])).toEqual([45]);
    expect(await read("heart", async () => [65])).toEqual([65]);
  });
  it("serves a second isolate from the shared cache without reading again", async () => {
    const { cache, store } = fakeCache();
    const load = vi.fn(async () => [{ id: "a", price: 75 }]);
    expect(await readThroughSharedCache(cache, "heart", load)).toEqual([
      { id: "a", price: 75 },
    ]);
    expect(await readThroughSharedCache(cache, "heart", load)).toEqual([
      { id: "a", price: 75 },
    ]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(1);
    // The key is a digest: a long id list never becomes a URL.
    expect([...store.keys()][0]).toMatch(
      /^https:\/\/public-catalogue\.invalid\/[0-9a-f]{64}$/,
    );
    await readThroughSharedCache(cache, "thyroid", load);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("never stores an empty result or a failure in the shared cache", async () => {
    const { cache, store } = fakeCache();
    expect(await readThroughSharedCache(cache, "a", async () => [])).toEqual(
      [],
    );
    expect(await readThroughSharedCache(cache, "b", async () => ({}))).toEqual(
      {},
    );
    await expect(
      readThroughSharedCache(cache, "c", async () => {
        throw new Error("unavailable");
      }),
    ).rejects.toThrow("unavailable");
    expect(store.size).toBe(0);
  });
  it("falls back to the loader when the shared cache is missing or broken", async () => {
    expect(await readThroughSharedCache(null, "a", async () => [1])).toEqual([
      1,
    ]);
    const broken: SharedCatalogueCache = {
      match: async () => {
        throw new Error("cache down");
      },
      put: async () => {
        throw new Error("cache down");
      },
    };
    expect(await readThroughSharedCache(broken, "a", async () => [2])).toEqual([
      2,
    ]);
  });
});
