"use client";

import { useEffect, useMemo, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { readMeResult } from "@/lib/identity/flow";
import { derivedChoice, type PixelLook } from "@/lib/sprites/pixel-look";
import { createPixelLookApi } from "../portal/pixel-look-api";

export type MyCharacter = { name: string | null; look: PixelLook | null };

/**
 * The caller's display name and pixel character for the check-in welcome card (D99): `/api/me` for the name and
 * member id, `/api/me/pixel-look` (index form, GAME-018 follow-up) for a stored look (else the look derived from the member id, as on the map).
 * Runs once while `enabled`; a failed read leaves the value null.
 */
export function useMyCharacter(apiFetch: ApiFetch, enabled: boolean): MyCharacter {
  const lookApi = useMemo(() => createPixelLookApi(apiFetch), [apiFetch]);
  const [out, setOut] = useState<MyCharacter>({ name: null, look: null });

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
      let look: PixelLook | null = null;
      if (memberId !== null) {
        const r = await lookApi.getIndexLook();
        look = r.ok && r.value ? r.value : derivedChoice(memberId);
      }
      if (live) setOut({ name, look });
    })();
    return () => {
      live = false;
    };
  }, [apiFetch, lookApi, enabled]);

  return out;
}
