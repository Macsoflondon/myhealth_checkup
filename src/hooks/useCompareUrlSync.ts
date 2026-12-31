/**
 * Two-way sync between the compare selection and the `?ids=` search param.
 *
 * URL wins on first load (so deep links and shared links always render the
 * intended side-by-side view); afterwards the store drives the URL, keeping
 * the address bar shareable as the user adds or removes tests.
 */
import { useEffect, useMemo, useRef, useState } from "react";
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
  selected: CompareTestData[];
  /** True while ids from the URL are being resolved into full test rows. */
  isHydrating: boolean;
  /** Ids present in the URL that no longer resolve to a live test. */
  missingIds: string[];
  /** True when the link's tests could not be read, which is not "none". */
  loadFailed: boolean;
  /** Reads the link's tests again after a failure. */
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
  }, [urlIds, unresolvedIds, fetched, selected, storeIds]);

  // Stored rows are only a fast first paint: once the selection is settled,
  // re-fetch every id and replace the snapshot with live data so corrected
  // biomarker counts, turnaround and clinical review always win.
  const refreshedFor = useRef<string>("");
  const refreshIds = useMemo(
    () => (storeIds.length > 0 ? storeIds : []),
    [storeIds],
  );
  const refreshKey = refreshIds.join(",");

  const { data: refreshed } = useQuery({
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
  }, [refreshed, refreshKey, selected]);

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

  return {
    selected: shouldLoadPanel ? hydratedPanel : selected,
    isHydrating:
      (shouldHydrate && isFetching) || (shouldLoadPanel && isPanelFetching),
    missingIds,
    loadFailed: shouldLoadPanel ? panelFailed : shouldHydrate && linkFailed,
    retry: () => void (shouldLoadPanel ? refetchPanel() : refetchLink()),
    isPanelView: shouldLoadPanel,
  };
}
