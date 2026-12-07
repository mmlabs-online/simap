"use client";

import { useEffect, useLayoutEffect } from "react";
import { commitSeason, readSeasonSetting } from "@/lib/season";
import { useApiFetch } from "../auth/api-fetch-context";
import { useSession } from "../session";
import { createSeasonSync } from "./season-sync";

/**
 * Applies the org's season from the session and keeps it current (SHL-04). It mounts per org generation, so an org
 * switch re-applies. It does not clear `data-season` on unmount: sign-in and the org picker keep the last org's season.
 */
export function SeasonController() {
  const session = useSession();
  const apiFetch = useApiFetch();
  const orgId = session?.orgId;
  const season = session?.season ?? null;

  useLayoutEffect(() => {
    if (!orgId) return;
    commitSeason({ storage: localStorage, root: document.documentElement }, orgId, season, {
      last: true,
    });
  }, [orgId, season]);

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
          r.ok ? r.json().then(readSeasonSetting) : undefined,
        ),
    });
    sync.start();
    return sync.stop;
  }, [orgId, apiFetch]);

  return null;
}
