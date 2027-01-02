/**
 * Two-way sync between the compare selection and the `?ids=` search param.
 *
 * URL wins on first load (so deep links and shared links always render the
 * intended side-by-side view); afterwards the store drives the URL, keeping
 * the address bar shareable as the user adds or removes tests.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "@/lib/router-compat";
import { CompareService } from "@/services/CompareService";
import { compareStore, useCompareItems } from "@/stores/compareStore";
import {
  COMPARE_IDS_PARAM,
  COMPARE_PANEL_PARAM,
  parseCompareIds,
  parseComparePanel,
  sameCompareIds,
  serialiseCompareIds,
} from "@/lib/compareUrl";

import type { CompareTestData } from "@/types";
import { useTestDetailsByIds } from "@/hooks/queries/useTestDetailsByIds";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";

interface CompareUrlSync {
  /** The chosen tests as read in this visit, never the copy the browser kept. */
  selected: CompareTestData[];
  /** True while the chosen tests are being read. */
  isHydrating: boolean;
  /** Ids present in the URL that no longer resolve to a live test. */
  missingIds: string[];
  /** True when the chosen tests could not be read, which is not "none". */
  loadFailed: boolean;
  /** Reads the chosen tests again after a failure. */
  retry: () => void;
  /** True when a ?panel= comparison drives the view (rows not in the store). */
  isPanelView: boolean;
}

export function useCompareUrlSync(): CompareUrlSync {
  const [searchParams, setSearchParams] = useSearchParams();
  const selected = useCompareItems();

  const urlIds = useMemo(
    () => parseCompareIds(searchParams.get(COMPARE_IDS_PARAM)),
    [searchParams],
  );
  const storeIds = useMemo(() => selected.map((t) => t.id), [selected]);

  // Ids the URL asks for that the store cannot satisfy yet.
  const unresolvedIds = useMemo(
    () => urlIds.filter((id) => !selected.some((t) => t.id === id)),
    [urlIds, selected],
  );

  const hydratedFromUrl = useRef(false);
  const shouldHydrate = !hydratedFromUrl.current && unresolvedIds.length > 0;

  const {
    data: fetched,
    isFetching,
    isError: linkFailed,
    refetch: refetchLink,
  } = useQuery({
    queryKey: ["compare", "byIds", unresolvedIds],
    queryFn: () => CompareService.getTestsByIds(unresolvedIds),
    enabled: shouldHydrate,
    staleTime: 5 * 60 * 1000,
  });

  // Panel -> store: "Compare all providers" arrives with ?panel=<canonical>
  // and no ids, so rebuild the equivalent-test set from the live catalogue.
  const panelSlug = useMemo(
    () => parseComparePanel(searchParams.get(COMPARE_PANEL_PARAM)),
    [searchParams],
  );
  const shouldLoadPanel = Boolean(panelSlug) && urlIds.length === 0;

  const {
    data: panelTests,
    isFetching: isPanelFetching,
    isError: panelFailed,
    refetch: refetchPanel,
  } = useQuery({
    queryKey: ["compare", "panel", panelSlug],
    queryFn: () => CompareService.getPanelTests(panelSlug as string),
    enabled: shouldLoadPanel,
    staleTime: 5 * 60 * 1000,
  });

  // Panel rows (including "not listed" placeholders) render straight from the
  // query and are never written into the global compare selection.
  const panelDetails = useTestDetailsByIds(
    shouldLoadPanel
      ? (panelTests ?? [])
          .filter((test) => test.available)
          .map((test) => test.id)
      : [],
  );
  const hydratedPanel = (panelTests ?? []).map((test) => {
    const detail = panelDetails[test.id];
    return detail
      ? {
          ...test,
          description: detail.description ?? test.description,
          biomarkersList: normalizeBiomarkers(detail.biomarkersList),
        }
      : test;
  });

  // Kept in state: once the found tests are stored the address loses the ids
  // that no longer resolve, and the visitor would never learn why.
  const [missingIds, setMissingIds] = useState<string[]>([]);

  // The browser keeps the selection for as long as the visitor likes, so a
  // kept row can hold a price that is weeks old. The kept rows say which
  // tests were chosen and in what order. The rows shown are these, read now.
  const [readNow, setReadNow] = useState<ReadonlyMap<string, CompareTestData>>(
    () => new Map(),
  );
  const markRead = useCallback(
    (rows: CompareTestData[]) =>
      setReadNow((prev) => {
        const next = new Map(prev);
        for (const row of rows) next.set(row.id, row);
        return next;
      }),
    [],
  );

  // URL -> store (once, on arrival with ids). A failed read leaves `fetched`
  // empty-handed, so the link stays unhandled and the address keeps its ids.
  useEffect(() => {
    if (hydratedFromUrl.current || urlIds.length === 0) return;
    if (unresolvedIds.length > 0 && !fetched) return;

    const pool = [...selected, ...(fetched ?? [])];
    const ordered = urlIds
      .map((id) => pool.find((t) => t.id === id))
      .filter((t): t is CompareTestData => Boolean(t));

    hydratedFromUrl.current = true;
    markRead(fetched ?? []);
    setMissingIds(urlIds.filter((id) => !ordered.some((t) => t.id === id)));
    if (
      ordered.length > 0 &&
      !sameCompareIds(
        ordered.map((t) => t.id),
        storeIds,
      )
    ) {
      compareStore.set(ordered);
    }
  }, [urlIds, unresolvedIds, fetched, selected, storeIds, markRead]);

  // Once the selection is settled, read every chosen test again and replace
  // the kept rows, so the next page that reads the selection finds the price,
  // biomarker count and turnaround the catalogue lists now.
  const refreshedFor = useRef<string>("");
  const refreshIds = useMemo(
    () => (storeIds.length > 0 ? storeIds : []),
    [storeIds],
  );
  const refreshKey = refreshIds.join(",");

  const {
    data: refreshed,
    isError: refreshFailed,
    isFetching: isRefreshing,
    refetch: refetchRefresh,
  } = useQuery({
    queryKey: ["compare", "refresh", refreshKey],
    queryFn: () => CompareService.getTestsByIds(refreshIds),
    enabled: refreshIds.length > 0 && !shouldLoadPanel,
    staleTime: 0,
    gcTime: 0,
  });

  useEffect(() => {
    if (!refreshed) return;
    if (refreshedFor.current === refreshKey) return;
    refreshedFor.current = refreshKey;

    const byId = new Map(refreshed.map((t) => [t.id, t]));
    // A stored test the catalogue no longer lists is left out and named, not
    // compared at its old price.
    const gone = selected.filter((t) => !byId.has(t.id)).map((t) => t.id);
    if (gone.length > 0)
      setMissingIds((prev) => [...new Set([...prev, ...gone])]);
    if (selected.length > 0)
      compareStore.set(selected.flatMap((t) => byId.get(t.id) ?? []));
    markRead(refreshed);
  }, [refreshed, refreshKey, selected, markRead]);

  // Store -> URL (after hydration, or immediately when the URL carries no ids).
  // While a panel drives the view the slug alone stays the shareable source of
  // truth — the id list is capped at five and would truncate the panel.
  useEffect(() => {
    if (panelSlug) return;
    if (urlIds.length > 0 && !hydratedFromUrl.current) return;
    if (sameCompareIds(storeIds, urlIds)) return;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const serialised = serialiseCompareIds(storeIds);
        if (serialised) next.set(COMPARE_IDS_PARAM, serialised);
        else next.delete(COMPARE_IDS_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [storeIds, urlIds, panelSlug, setSearchParams]);

  // A chosen test with no row read in this visit is not shown: the page waits
  // for the read, and says so when the read fails.
  const shown = useMemo(
    () => selected.flatMap((test) => readNow.get(test.id) ?? []),
    [selected, readNow],
  );
  const awaitsRead = !shouldLoadPanel && shown.length < selected.length;
  const refreshBroke = awaitsRead && refreshFailed && !isRefreshing;
  const linkBroke = shouldHydrate && linkFailed;

  return {
    selected: shouldLoadPanel ? hydratedPanel : shown,
    isHydrating:
      (shouldHydrate && isFetching) ||
      (shouldLoadPanel && isPanelFetching) ||
      (awaitsRead && !refreshBroke && !linkBroke),
    missingIds,
    loadFailed: shouldLoadPanel ? panelFailed : linkBroke || refreshBroke,
    retry: () => {
      if (shouldLoadPanel) void refetchPanel();
      else if (linkBroke) void refetchLink();
      else void refetchRefresh();
    },
    isPanelView: shouldLoadPanel,
  };
}
