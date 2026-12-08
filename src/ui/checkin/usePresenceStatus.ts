"use client";

import { useCallback, useRef, useState } from "react";
import { statusOutcome, type PresenceStatus } from "@/lib/presence/status";
import type { MyPresenceDto } from "@/lib/presence/types";
import type { PresenceApi } from "./presence-api";

/** Sets or clears the viewer's presence status (PRE-10). One request at a time, not optimistic. */
export function usePresenceStatus({
  api,
  apply,
  refreshMine,
  refreshRoom,
}: {
  api: PresenceApi;
  apply: (presence: MyPresenceDto | null) => void;
  refreshMine: () => Promise<boolean>;
  refreshRoom: () => void | Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const running = useRef(false);

  const setStatus = useCallback(
    async (status: PresenceStatus | null) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setErrorCode(null);
      try {
        const r = await api.setStatus(status);
        const out = statusOutcome(r.ok ? { ok: true } : r);
        if (r.ok && out.apply) {
          apply(r.value);
          void refreshRoom();
        }
        if (out.refreshMine) void refreshMine();
        setErrorCode(out.errorCode);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [api, apply, refreshMine, refreshRoom],
  );

  return { busy, errorCode, setStatus };
}
