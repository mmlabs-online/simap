"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CharactersResult } from "./characters-api";

type State<T> = {
  status: "loading" | "error" | "ready";
  data: T | null;
  errorCode: string | null;
};

/** Loads one value. Stale responses (an older request, or after unmount) are dropped. `load` must be stable. */
export function useLoaded<T>(load: () => Promise<CharactersResult<T>>) {
  const [state, setState] = useState<State<T>>({ status: "loading", data: null, errorCode: null });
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
    const result = await load();
    if (!mounted.current || id !== counter.current) return;
    setState(
      result.ok
        ? { status: "ready", data: result.value, errorCode: null }
        : { status: "error", data: null, errorCode: result.code },
    );
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...state, reload };
}
