"use client";

import { useEffect, useMemo } from "react";
import { refsKey, type WornRef } from "@/lib/sprites/worn-sheets";
import type { Atlas } from "./loadAtlas";
import { useWardrobeSheets } from "./useWardrobeSheets";
import { wornLayers } from "./worn-sheets";

/**
 * `base` plus the sheets of the worn uploaded items `refs`, requested once each and drawn as they arrive. `base`
 * itself while there is nothing to draw (no refs or nothing ready), so orgs without uploads see no change.
 */
export function useWornSheets(base: Atlas | null, refs: readonly WornRef[]): Atlas | null {
  const { store, version } = useWardrobeSheets();
  const key = refsKey(refs);
  // Memoised on the content of refs, not its identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => refs, [key]);
  useEffect(() => {
    if (store && stable.length > 0) store.want(stable);
  }, [store, stable]);
  return useMemo(
    () => (base && store && stable.length > 0 ? wornLayers(base, stable, store.get) : base),
    // `version` changes whenever a sheet settles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, store, stable, version],
  );
}
