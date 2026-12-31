import { supabase } from "@/integrations/supabase/client";

/**
 * A short memory for "is this person an admin" answers, so moving between
 * Crux Control pages does not ask again. It lasts no longer than the session
 * it was asked in: a sign-out or a sign-in, in this tab or another, empties
 * it. Keyed on the account alone it outlived the session, and signing in
 * again within five minutes opened Crux Control without asking for the code.
 */
export interface SessionCache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  delete(key: string): void;
}

const caches = new Set<Map<string, unknown>>();
let watching = false;

function watchSession(): void {
  if (watching) return;
  watching = true;
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" || event === "SIGNED_IN")
      for (const cache of caches) cache.clear();
  });
}

export function createSessionCache<T>(ttlMs: number): SessionCache<T> {
  const entries = new Map<string, { value: T; at: number }>();
  caches.add(entries);
  return {
    get: (key) => {
      const entry = entries.get(key);
      return entry && Date.now() - entry.at < ttlMs ? entry.value : undefined;
    },
    set: (key, value) => {
      watchSession();
      entries.set(key, { value, at: Date.now() });
    },
    delete: (key) => void entries.delete(key),
  };
}
