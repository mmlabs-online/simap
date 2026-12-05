"use client";

import { useEffect, useMemo, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { readMeResult } from "@/lib/identity/flow";
import { lookOptionsOf } from "@/lib/character-look/refs";
import { characterOfStored, characterOfView } from "@/lib/character-look/resolve";
import type { CharacterLook } from "@/lib/sprites/character";
import { createPixelLookApi } from "../portal/pixel-look-api";

export type MyCharacter = { name: string | null; character: CharacterLook | null };

/**
 * The caller's display name and pixel character for the check-in welcome card (D99): `/api/me` for the name and
 * member id, `/api/me/look` with the org's option lists (VIS-06) for the resolved character (the look derived from the member id when none is stored, as on the map).
 * Runs once while `enabled`; a failed read leaves the value null.
 */
export function useMyCharacter(apiFetch: ApiFetch, enabled: boolean): MyCharacter {
  const lookApi = useMemo(() => createPixelLookApi(apiFetch), [apiFetch]);
  const [out, setOut] = useState<MyCharacter>({ name: null, character: null });

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void (async () => {
      let name: string | null = null;
      let memberId: string | null = null;
      try {
        const read = await readMeResult(await apiFetch("/api/me"));
        if (!read.network) {
          name = read.me?.member?.displayName ?? null;
          memberId = read.me?.member?.id ?? null;
        }
      } catch {
        // name and character stay unknown
      }
      let character: CharacterLook | null = null;
      if (memberId !== null) {
        const [own, options, items] = await Promise.all([
          lookApi.get(),
          lookApi.loadOptions(),
          lookApi.loadItems(),
        ]);
        character =
          options.ok && items.ok
            ? characterOfStored(
                { v2: own.ok ? own.value : null, v1: null, seed: memberId },
                lookOptionsOf(options.value, items.value),
              )
            : characterOfView({ look: null }, memberId);
      }
      if (live) setOut({ name, character });
    })();
    return () => {
      live = false;
    };
  }, [apiFetch, lookApi, enabled]);

  return out;
}
