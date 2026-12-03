"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { REQUEST_LIMITS } from "@/lib/requests/types";
import type { SeatDto } from "@/lib/seats/types";
import type { RequestsApi } from "../requests/requests-api";
import {
  pendingRequestFor,
  settleCancel,
  settleRequest,
  type PendingLookup,
  type Settled,
} from "./checkin-seat-actions";

/** Request and cancel for the seat open on the check-in panel. One write at a time; the client never retries. */
export function useCheckinSeatRequest({
  requestsApi,
  seatId,
  refresh,
  onGone,
}: {
  requestsApi: Pick<RequestsApi, "create" | "cancel" | "mine">;
  seatId: string | null;
  refresh: () => Promise<void>;
  onGone: () => void;
}) {
  const [pending, setPending] = useState<PendingLookup>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const busyRef = useRef(false);
  const counter = useRef(0);
  const seatRef = useRef<string | null>(seatId);

  const lookup = useCallback(
    async (id: string) => {
      const n = ++counter.current;
      const r = await requestsApi.mine(undefined, REQUEST_LIMITS.maxLimit);
      if (n !== counter.current) return;
      setPending(
        r.ok
          ? { status: "ready", requestId: pendingRequestFor(r.value.items, id) }
          : { status: "error" },
      );
    },
    [requestsApi],
  );

  useEffect(() => {
    seatRef.current = seatId;
    setNotice(null);
    setInfo(null);
    if (seatId === null) {
      counter.current++;
      return;
    }
    setPending({ status: "loading" });
    void lookup(seatId);
    return () => {
      counter.current++;
    };
  }, [seatId, lookup]);

  const apply = useCallback(
    async (id: string, s: Settled) => {
      if (seatRef.current !== id) return;
      setNotice(s.notice);
      setInfo(s.info);
      if (s.pending === "reread") await lookup(id);
      else if (s.pending !== "keep") {
        counter.current++;
        setPending({ status: "ready", requestId: s.pending });
      }
      if (s.closePanel) onGone();
      if (s.refresh) await refresh();
      if (s.refresh && s.pending !== "reread") await lookup(id);
    },
    [lookup, onGone, refresh],
  );

  const run = useCallback(
    async (id: string, call: () => Promise<Settled>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setNotice(null);
      setInfo(null);
      try {
        await apply(id, await call());
      } finally {
        busyRef.current = false;
        setBusy(false);
        setFocusSignal((n) => n + 1);
      }
    },
    [apply],
  );

  const request = useCallback(
    (seat: SeatDto) => run(seat.id, async () => settleRequest(await requestsApi.create(seat.id))),
    [run, requestsApi],
  );
  const cancel = useCallback(
    (requestId: string) =>
      seatRef.current === null
        ? Promise.resolve()
        : run(seatRef.current, async () => settleCancel(await requestsApi.cancel(requestId))),
    [run, requestsApi],
  );

  return { pending, busy, notice, info, focusSignal, request, cancel };
}
