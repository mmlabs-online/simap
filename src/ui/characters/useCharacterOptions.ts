"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CharacterOptionsDto } from "@/lib/character-options/types";
import type { CharactersResult } from "./characters-api";

type State = {
  status: "loading" | "error" | "ready";
  data: CharacterOptionsDto | null;
  errorCode: string | null;
};

/** Loads the org's character options. Stale responses (an older request, or after unmount) are dropped. `load` must be stable. */
export function useCharacterOptions(load: () => Promise<CharactersResult<CharacterOptionsDto>>) {
  const [state, setState] = useState<State>({ status: "loading", data: null, errorCode: null });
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
