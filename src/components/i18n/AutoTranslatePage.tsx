/* eslint-disable @typescript-eslint/no-explicit-any -- TODO: type properly; inherited from upstream merge 2026-07-10 */
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { getFallbackLabel } from "@/i18n/fallbackLabels";
import { isTrackingFreePath } from "@/lib/security-headers";

/**
 * Global DOM auto-translator — tuned for zero-perceived-latency.
 *
 * When the active language is not English, this walks the rendered DOM and
 * translates:
 *   - visible text nodes
 *   - alt, aria-label, title, placeholder attributes
 *
 * Speed strategy:
 *   1. **localStorage cache** — cached translations apply synchronously with
 *      no network call. Repeat visits / language flips are instant.
 *   2. **Viewport-first pass** — elements currently in view are translated in
 *      the first batch so the user sees translated content immediately.
 *   3. **Parallel batches** — remaining strings are translated with bounded
 *      concurrency (6 in flight) instead of sequentially.
 *   4. **No debounce on language switch** — initial run fires immediately;
 *      only DOM mutations are debounced.
 *   5. **English restore is synchronous** — stashed originals swap back with
 *      no network call.
 */

const BATCH_SIZE = 48; // edge function caps at 50
const MAX_LEN = 2000;
const MUTATION_DEBOUNCE_MS = 120; // was 350
const MAX_PARALLEL = 6;
const STORAGE_KEY = "mhc:i18n:cache:v1";

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "CODE",
  "PRE",
  "KBD",
  "SAMP",
  "SVG",
  "PATH",
  "CANVAS",
  "IFRAME",
]);

/**
 * Elements whose text is what a person typed or picked, not the page's own
 * words. React keeps a controlled textarea's value as a text node inside it,
 * so the walk used to collect health words while they were being typed
 * (found 30/12/2026). Their placeholder and label attributes are still the
 * page's words and stay translatable.
 */
const TYPED_TAGS = new Set(["TEXTAREA", "INPUT", "SELECT", "OPTION"]);

const ATTR_KEYS = ["alt", "aria-label", "title", "placeholder"] as const;
const FOLLOW_UP_SWEEPS_MS = [250, 900, 1800];

// Sourced from a shared module (see `src/i18n/fallbackLabels.ts`) so
// tests/audits and i18next's `parseMissingKeyHandler` share the same
// dictionary. Do not inline additions here — add them in that module.

// ── Persistent cache ────────────────────────────────────────────────────────
const cache = new Map<string, string>();
const inflight = new Set<string>();
let persistTimer: number | null = null;

function loadCache() {
  if (cache.size > 0) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as [string, string][];
    parsed.forEach(([k, v]) => cache.set(k, v));
  } catch {
    /* ignore */
  }
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      // Cap to last ~5000 entries to avoid runaway growth
      const entries = Array.from(cache.entries()).slice(-5000);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      /* quota exceeded — ignore */
    }
  }, 1000);
}

// ── Helpers ─────────────────────────────────────────────────────────────────
function shouldSkipNode(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.getAttribute?.("data-no-translate") === "true") return true;
    if (cur.getAttribute?.("translate") === "no") return true;
    cur = cur.parentElement;
  }
  return false;
}

/** Text inside a form control or an editable region is the person's own. */
function holdsTypedText(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (TYPED_TAGS.has(cur.tagName)) return true;
    const editable = cur.getAttribute?.("contenteditable");
    if (editable !== null && editable !== undefined && editable !== "false")
      return true;
    cur = cur.parentElement;
  }
  return false;
}

function isTranslatable(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2 || trimmed.length > MAX_LEN) return false;
  if (/^[\d\s.,£$€%+\-/:()×x]+$/.test(trimmed)) return false;
  if (/^https?:\/\//.test(trimmed)) return false;
  if (!/[a-zA-Z]/.test(trimmed)) return false;
  return true;
}

interface Pending {
  text: string;
  apply: (translated: string) => void;
  inViewport: boolean;
}

function isElementInViewport(el: Element): boolean {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  return r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
}

function localTranslation(lang: string, text: string): string | undefined {
  return getFallbackLabel(text, lang) ?? undefined;
}

function collectPending(root: Node, lang: string): Pending[] {
  const pending: Pending[] = [];

  // 1. Text nodes
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const parent = n.parentElement;
      if (!parent || shouldSkipNode(parent) || holdsTypedText(parent))
        return NodeFilter.FILTER_REJECT;
      const text = n.nodeValue ?? "";
      if (!isTranslatable(text)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let node: Node | null;
  while ((node = walker.nextNode())) {
    const textNode = node as Text;
    if (textNode.parentElement?.closest('[data-translating="true"]')) continue;
    const original =
      (textNode as any).__i18nOriginal ?? textNode.nodeValue ?? "";
    (textNode as any).__i18nOriginal = original;

    const leading = textNode.nodeValue?.match(/^\s*/)?.[0] ?? "";
    const trailing = textNode.nodeValue?.match(/\s*$/)?.[0] ?? "";
    const core = original.trim();
    if (!core) continue;

    const local = localTranslation(lang, core);
    if (local) {
      textNode.nodeValue = leading + local + trailing;
      continue;
    }

    const cached = cache.get(`${lang}::${core}`);
    if (cached) {
      const nextValue = leading + cached + trailing;
      if (textNode.nodeValue !== nextValue) textNode.nodeValue = nextValue;
      continue;
    }
    const parent = textNode.parentElement;
    pending.push({
      text: core,
      inViewport: parent ? isElementInViewport(parent) : false,
      apply: (translated) => {
        textNode.nodeValue = leading + translated + trailing;
      },
    });
  }

  // 2. Attributes on every element
  const elements =
    root instanceof Element
      ? [root, ...Array.from(root.querySelectorAll("*"))]
      : Array.from((root as Document | DocumentFragment).querySelectorAll("*"));

  for (const el of elements) {
    if (shouldSkipNode(el)) continue;
    for (const attr of ATTR_KEYS) {
      const raw = el.getAttribute(attr);
      if (!raw) continue;
      const stashKey = `__i18n_${attr}`;
      const original = (el as any)[stashKey] ?? raw;
      (el as any)[stashKey] = original;

      const core = original.trim();
      if (!isTranslatable(core)) continue;

      const local = localTranslation(lang, core);
      if (local) {
        if (el.getAttribute(attr) !== local) el.setAttribute(attr, local);
        continue;
      }

      const cached = cache.get(`${lang}::${core}`);
      if (cached) {
        if (el.getAttribute(attr) !== cached) el.setAttribute(attr, cached);
        continue;
      }
      pending.push({
        text: core,
        inViewport: isElementInViewport(el),
        apply: (translated) => el.setAttribute(attr, translated),
      });
    }
  }

  return pending;
}

function restoreEnglish(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const t = node as Text;
    const original = (t as any).__i18nOriginal;
    if (typeof original === "string") t.nodeValue = original;
  }
  const elements =
    root instanceof Element
      ? [root, ...Array.from(root.querySelectorAll("*"))]
      : Array.from((root as Document | DocumentFragment).querySelectorAll("*"));
  for (const el of elements) {
    for (const attr of ATTR_KEYS) {
      const original = (el as any)[`__i18n_${attr}`];
      if (typeof original === "string") el.setAttribute(attr, original);
    }
  }
}

/**
 * Strings already sent once in this page view, answered or not. The function
 * refuses a caller who is not signed in, and a failed batch used to be sent
 * again on every sweep and every change to the page: 178 refused calls from
 * 21 addresses in six and a half hours on 29/12/2026.
 */
const asked = new Set<string>();

/** The translate function answers 401 without a session, so do not ask. */
async function hasSession(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  } catch {
    return false;
  }
}

async function translateBatch(
  texts: string[],
  lang: string,
): Promise<Record<string, string>> {
  const fresh = texts.filter((t) => !asked.has(`${lang}::${t}`));
  if (fresh.length === 0) return {};
  fresh.forEach((t) => asked.add(`${lang}::${t}`));
  try {
    const { data, error } = await supabase.functions.invoke("translate", {
      body: { texts: fresh, language: lang },
    });
    if (error || !data?.translations) return {};
    return data.translations as Record<string, string>;
  } catch {
    return {};
  }
}

// Bounded-parallel processor
async function runChunks<T>(
  items: T[][],
  worker: (chunk: T[]) => Promise<void>,
  concurrency: number,
) {
  let idx = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (idx < items.length) {
        const my = idx++;
        await worker(items[my]);
      }
    },
  );
  await Promise.all(runners);
}

export function AutoTranslatePage() {
  const { i18n } = useTranslation();
  const location = useLocation();
  const lang = (i18n.language || "en").split("-")[0];
  const timerRef = useRef<number | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);

  useEffect(() => {
    loadCache();

    // Admin and account pages are never sent anywhere: they show email
    // addresses, incident notes and, later, a member's own record.
    if (lang === "en" || isTrackingFreePath(location.pathname)) {
      observerRef.current?.disconnect();
      observerRef.current = null;
      restoreEnglish(document.body);
      return;
    }

    let running = false;
    let rerun = false;
    let disposed = false;

    const applyChunkResults = (pending: Pending[]) => {
      pending.forEach((p) => {
        const tr = cache.get(`${lang}::${p.text}`);
        if (tr) p.apply(tr);
      });
    };

    const run = async () => {
      if (running) {
        rerun = true;
        return;
      }
      running = true;
      try {
        observerRef.current?.disconnect();

        const pending = collectPending(document.body, lang);
        if (pending.length === 0) return;

        // Split into viewport-first + rest so users see translated content
        // for the section they're looking at immediately.
        const viewport: Pending[] = [];
        const rest: Pending[] = [];
        pending.forEach((p) => (p.inViewport ? viewport : rest).push(p));

        const uniqueOf = (arr: Pending[]) =>
          Array.from(
            new Set(
              arr
                .map((p) => p.text)
                .filter((t) => !inflight.has(`${lang}::${t}`)),
            ),
          );

        const dispatch = async (bucket: Pending[]) => {
          const unique = uniqueOf(bucket);
          if (unique.length === 0) {
            applyChunkResults(bucket);
            return;
          }
          unique.forEach((t) => inflight.add(`${lang}::${t}`));

          const chunks: string[][] = [];
          for (let i = 0; i < unique.length; i += BATCH_SIZE) {
            chunks.push(unique.slice(i, i + BATCH_SIZE));
          }

          // Stored and built-in translations were applied above. New ones
          // need the function, which serves signed-in callers only.
          if (!(await hasSession())) {
            unique.forEach((t) => inflight.delete(`${lang}::${t}`));
            return;
          }

          await runChunks(
            chunks,
            async (chunk) => {
              const result = await translateBatch(chunk, lang);
              Object.entries(result).forEach(([src, tr]) => {
                cache.set(`${lang}::${src}`, tr);
              });
              // Apply as each chunk arrives — progressive rendering
              if (!disposed) applyChunkResults(bucket);
            },
            MAX_PARALLEL,
          );

          unique.forEach((t) => inflight.delete(`${lang}::${t}`));
          schedulePersist();
        };

        // Fire viewport first, then background — but don't await viewport
        // before starting rest; parallel is faster.
        await Promise.all([dispatch(viewport), dispatch(rest)]);
      } finally {
        reattach();
        running = false;
        if (rerun && !disposed) {
          rerun = false;
          debouncedRun();
        }
      }
    };

    const reattach = () => {
      if (!observerRef.current || disposed) return;
      observerRef.current.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    };

    const debouncedRun = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(run, MUTATION_DEBOUNCE_MS);
    };

    const observer = new MutationObserver(() => debouncedRun());
    observerRef.current = observer;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    // Initial pass — NO debounce. Synchronously applies cached translations,
    // then network-fetches the rest with viewport priority.
    run();
    const followUpTimers = FOLLOW_UP_SWEEPS_MS.map((ms) =>
      window.setTimeout(run, ms),
    );

    return () => {
      disposed = true;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      followUpTimers.forEach((timer) => window.clearTimeout(timer));
      observer.disconnect();
      observerRef.current = null;
    };
  }, [lang, location.pathname]);

  return null;
}

export default AutoTranslatePage;
