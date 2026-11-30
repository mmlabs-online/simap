"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MemberSyncState } from "@/lib/members/types";
import type { MembersApi } from "./members-api";

export type MemberSyncControl = {
  state: MemberSyncState;
  running: boolean;
  errorCode: string | null;
  runNow: () => void;
};

/**
 * Manager+ only (`enabled`). Loads the sync state; when sync is configured, runs `auto` once per mount (the server
 * skips it while the last success is under a day old) and calls `onSynced` when it changed members.
 * Returns null while loading, for a User, or when the feature is off.
 */
export function useMemberSync(
  api: MembersApi,
  enabled: boolean,
  onSynced: () => void,
): MemberSyncControl | null {
  const [state, setState] = useState<MemberSyncState | null>(null);
  const [running, setRunning] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const synced = useRef(onSynced);
  synced.current = onSynced;
  const live = useRef(true);

  const run = useCallback(
    async (mode: "auto" | "now") => {
      setRunning(true);
      setErrorCode(null);
      const r = await api.sync(mode);
      if (!live.current) return;
      setRunning(false);
      if (!r.ok) {
        setErrorCode(r.code);
        return;
      }
      setState(r.value.state);
      if (r.value.ran) synced.current();
    },
    [api],
  );

  useEffect(() => {
    live.current = true;
    if (!enabled) return;
    void (async () => {
      const r = await api.syncState();
      if (!live.current || !r.ok) return;
      setState(r.value);
      if (r.value.enabled) await run("auto");
    })();
    return () => {
      live.current = false;
    };
  }, [api, enabled, run]);

  if (!enabled || state === null || !state.enabled) return null;
  return { state, running, errorCode, runNow: () => void run("now") };
}
