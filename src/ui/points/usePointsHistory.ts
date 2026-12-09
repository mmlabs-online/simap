"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appendUnique } from "../members/members-state";
import type { PointsMemberResult, PointsPage } from "./points-member-api";

type State<T> = {
  status: "loading" | "error" | "ready";
  items: T[];
  nextCursor: string | null;
  loadingMore: boolean;
  errorCode: string | null;
  /** A failed Load more: the loaded rows stay, the same cursor is retried. */
  moreErrorCode: string | null;
};

const LOADING: State<never> = {
  status: "loading",
  items: [],
  nextCursor: null,
  loadingMore: false,
  errorCode: null,
  moreErrorCode: null,
};

/** A paged history list. `load` must be stable; stale answers (older request, unmounted) are dropped. */
export function usePointsHistory<T extends { id: string }>(
  load: (before?: string) => Promise<PointsMemberResult<PointsPage<T>>>,
) {
  const [state, setState] = useState<State<T>>(LOADING);
  const counter = useRef(0);
  const mounted = useRef(true);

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
    setState(
      r.ok
        ? { ...LOADING, status: "ready", items: r.value.items, nextCursor: r.value.nextCursor }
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

  return { ...state, hasMore: state.nextCursor !== null, reload, loadMore };
}
