/**
 * Lightweight cross-page compare selection store.
 * Persisted to localStorage, subscribable via useSyncExternalStore.
 */
import { useSyncExternalStore } from "react";
import type { CompareTestData } from "@/types";
import { baseTestId } from "@/lib/collectionVariants";

// Version suffix: bumping it discards older cached snapshots, whose price was
// sometimes the test alone and sometimes the total, with no collection route.
const STORAGE_KEY = "mhc:compare:v3";

/** Placeholder "not listed" columns are view-only and never selectable. */
export const isPlaceholderTest = (t: CompareTestData): boolean =>
  t.available === false || t.id.startsWith("unlisted-");

let items: CompareTestData[] = load();
const listeners = new Set<() => void>();

function load(): CompareTestData[] {
  if (typeof window === "undefined") return [];
  try {
    window.localStorage.removeItem("mhc:compare");
    window.localStorage.removeItem("mhc:compare:v2");
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    // Older snapshots may hold synthetic `id::route` variant ids, which never
    // resolve against the catalogue — normalise them back to real row ids.
    const parsed = JSON.parse(raw) as CompareTestData[];
    const seen = new Set<string>();
    return parsed.filter((t) => {
      if (isPlaceholderTest(t)) return false;
      t.id = baseTestId(t.id);
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  } catch {
    return [];
  }
}

function persist() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* quota / private mode — ignore */
  }
}

function emit() {
  persist();
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      items = load();
      listeners.forEach((l) => l());
    }
  });
}

export const compareStore = {
  getAll(): CompareTestData[] {
    return items;
  },
  has(id: string): boolean {
    return items.some((t) => t.id === id);
  },
  add(test: CompareTestData) {
    if (isPlaceholderTest(test)) return;
    if (items.some((t) => t.id === test.id)) return;
    items = [...items, test];
    emit();
  },
  remove(id: string) {
    const next = items.filter((t) => t.id !== id);
    if (next.length === items.length) return;
    items = next;
    emit();
  },
  toggle(test: CompareTestData) {
    if (this.has(test.id)) this.remove(test.id);
    else this.add(test);
  },
  set(next: CompareTestData[]) {
    items = next.filter((t) => !isPlaceholderTest(t));
    emit();
  },
  clear() {
    if (items.length === 0) return;
    items = [];
    emit();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

// Stable empty snapshot: returning a fresh array each call makes React warn
// about an uncached getServerSnapshot and can loop during hydration.
const EMPTY_COMPARE: readonly CompareTestData[] = Object.freeze([]);

export function useCompareItems(): CompareTestData[] {
  return useSyncExternalStore(
    (cb) => compareStore.subscribe(cb),
    () => compareStore.getAll(),
    () => EMPTY_COMPARE as CompareTestData[],
  );
}
