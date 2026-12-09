"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appendUnique } from "../members/members-state";
import type { PointsPage } from "../points/points-member-api";
import type { MissionsResult } from "./missions-api";

type State<T> = {
  status: "loading" | "error" | "ready";
  items: T[];
  nextCursor: string | null;
  loadingMore: boolean;
  errorCode: string | null;
  /** A failed Load more: the loaded rows stay, the same cursor is retried. */
  moreErrorCode: string | null;
  /** A failed refresh: the rows stay on screen and an inline alert shows the code. */
  refreshErrorCode: string | null;
};

const LOADING: State<never> = {
  status: "loading",
  items: [],
  nextCursor: null,
  loadingMore: false,
  errorCode: null,
  moreErrorCode: null,
  refreshErrorCode: null,
};

/**
 * A paged missions list. `load` must be stable. Stale answers (older request, unmounted) are dropped.
 * `refresh()` re-fetches the first page without going back to `loading`, so rows and focus stay in place.
 * `onFirstPage` sees every first page that was read (the page uses it for `waiting`).
 */
export function useMissionPages<P extends PointsPage<{ id: string }>>(
  load: (before?: string) => Promise<MissionsResult<P>>,
  onFirstPage?: (page: P) => void,
) {
  type T = P["items"][number];
  const [state, setState] = useState<State<T>>(LOADING);
  const counter = useRef(0);
  const mounted = useRef(true);
  const onFirst = useRef(onFirstPage);
  useEffect(() => {
    onFirst.current = onFirstPage;
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const id = ++counter.current;
    setState(LOADING);
    const r = await load();
    if (!mounted.current || id !== counter.current) return;
    if (r.ok) onFirst.current?.(r.value);
    setState(
      r.ok
        ? { ...LOADING, status: "ready", items: r.value.items, nextCursor: r.value.nextCursor }
        : { ...LOADING, status: "error", errorCode: r.code },
    );
  }, [load]);

  const refresh = useCallback(async () => {
    const id = ++counter.current;
    const r = await load();
    if (!mounted.current || id !== counter.current) return;
    if (r.ok) onFirst.current?.(r.value);
    setState((s) =>
      r.ok
        ? {
            ...LOADING,
            status: "ready",
            items: r.value.items,
            nextCursor: r.value.nextCursor,
          }
        : s.status === "ready"
          ? { ...s, loadingMore: false, refreshErrorCode: r.code }
          : { ...LOADING, status: "error", errorCode: r.code },
    );
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadMore = useCallback(async () => {
    if (state.nextCursor === null || state.loadingMore) return;
    const id = counter.current;
    setState((s) => ({ ...s, loadingMore: true, moreErrorCode: null }));
    const r = await load(state.nextCursor);
    if (!mounted.current || id !== counter.current) return;
    setState((s) =>
      r.ok
        ? {
            ...s,
            items: appendUnique(s.items, r.value.items),
            nextCursor: r.value.nextCursor,
            loadingMore: false,
          }
        : { ...s, loadingMore: false, moreErrorCode: r.code },
    );
  }, [load, state.nextCursor, state.loadingMore]);

  return { ...state, hasMore: state.nextCursor !== null, reload, refresh, loadMore };
}
