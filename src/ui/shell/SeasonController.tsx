"use client";

import { useEffect, useLayoutEffect } from "react";
import { commitSeasonState, parseEffectsList, readOrgSetting } from "@/lib/season";
import { useApiFetch } from "../auth/api-fetch-context";
import { useSession } from "../session";
import { createSeasonSync } from "./season-sync";

/**
 * Applies the org's season and effects from the session and keeps it current (SHL-04). It mounts per org generation, so an org
 * switch re-applies. It does not clear `data-season` on unmount: sign-in and the org picker keep the last org's season.
 */
export function SeasonController() {
  const session = useSession();
  const apiFetch = useApiFetch();
  const orgId = session?.orgId;
  const season = session?.season ?? null;
  const effectsKey = (session?.effects ?? []).join(",");

  useLayoutEffect(() => {
    if (!orgId) return;
    commitSeasonState(
      { storage: localStorage, root: document.documentElement },
      orgId,
      { season, effects: parseEffectsList(effectsKey) },
      { last: true },
    );
  }, [orgId, season, effectsKey]);

  useEffect(() => {
    if (!orgId) return;
    const sync = createSeasonSync({
      orgId,
      storage: localStorage,
      root: document.documentElement,
      win: window,
      doc: document,
      now: Date.now,
      fetchSetting: (signal) =>
        apiFetch("/api/org/settings", { signal }).then((r) =>
          r.ok ? r.json().then(readOrgSetting) : undefined,
        ),
    });
    sync.start();
    return sync.stop;
  }, [orgId, apiFetch]);

  return null;
}
