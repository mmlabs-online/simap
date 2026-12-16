"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LotteryApi } from "./lottery-api";
import { createLotterySync, type LotterySnapshot } from "./lottery-sync";

export type { LotterySnapshot } from "./lottery-sync";

export type LotteryStatus = "idle" | "loading" | "ready" | "error";

/**
 * The SiLoteri state of the shown room (GAM-02, GAM-05). `active`: the room has the kiosk, so the state is read;
 * otherwise nothing is fetched. `live`: the signal stream is up (no interval poll then). `refresh` is for a
 * `lottery` signal and `ready`. A failed read keeps the last snapshot.
 */
export function useLotteryState(api: LotteryApi, o: { active: boolean; live: boolean }) {
  const [snapshot, setSnapshot] = useState<LotterySnapshot | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const sync = useMemo(
    () =>
      createLotterySync({
        api,
        perfNow: () => performance.now(),
        isVisible: () => document.visibilityState === "visible",
        onState: (s) => {
          setSnapshot(s);
          setErrorCode(null);
        },
        onError: setErrorCode,
      }),
    [api],
  );
  useEffect(() => {
    sync.setLive(o.live);
  }, [sync, o.live]);
  useEffect(() => {
    if (!o.active) {
      setSnapshot(null);
      setErrorCode(null);
      return;
    }
    sync.start();
    return () => sync.stop();
  }, [sync, o.active]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") sync.visible();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [sync]);
  useEffect(() => () => sync.dispose(), [sync]);

  const refresh = useCallback(() => {
    setErrorCode(null);
    sync.refresh();
  }, [sync]);
  let status: LotteryStatus = "loading";
  if (!o.active) status = "idle";
  else if (snapshot) status = "ready";
  else if (errorCode) status = "error";
  return { snapshot: o.active ? snapshot : null, status, errorCode, refresh };
}

export type LotteryState = ReturnType<typeof useLotteryState>;
