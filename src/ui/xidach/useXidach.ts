"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clockFrom, type ServerClock } from "@/lib/lottery/clock";
import type { OpenRoundInput } from "@/lib/validate/xidach";
import {
  followMine,
  isLiveRound,
  mergeAnswer,
  nextWake,
  sheetFor,
  tableButton,
  type SheetIntent,
} from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { Timed } from "../pet-battle/battle-api";
import { createBattleSync, ownPollMs } from "../pet-battle/battle-sync";
import { createRoundFlow, IDLE_FLOW, isEmptyOwnRound, type FlowState } from "./round-flow";
import type { XidachApi } from "./table-api";
import type { RoomXidachSnapshot } from "./useRoomXidach";

/** The round's own members read soon after a boundary. */
const OWN_MARGIN_MS = 250;
/** Read at least this often during an own round, so it never hangs after the retries. */
const SAFETY_POLL_MS = 10_000;

type Followed = { serverNow: string; round: RoundView; clock: ServerClock };

const clockOf = (t: Timed<{ serverNow: string }>): ServerClock | null =>
  clockFrom({
    serverNow: t.value.serverNow,
    sentAtPerf: t.sentAtPerf,
    receivedAtPerf: t.receivedAtPerf,
  });

/**
 * The member's own side of xì dách on the check-in page (GAM-16): the own state, what the sheet shows, the table button
 * and the page events. `/me` is read once per page load, then while an own round is live or a form is open. A D86
 * account reads nothing.
 */
export function useXidach(
  api: XidachApi,
  o: {
    /** The shown room. */
    roomId: string | null;
    superAdmin: boolean;
    /** The signal stream of the shown room is up. */
    live: boolean;
    /** The room read of the shown room (`useRoomXidach`). */
    room: RoomXidachSnapshot | null;
    /** The own character is by the table of the room it is checked in to. */
    near: boolean;
    /** Returns the number of the first room read sent from now on. */
    refreshRoom: () => number;
  },
) {
  const [intent, setIntent] = useState<SheetIntent | null>(null);
  const [me, setMe] = useState<MyXidachState | null>(null);
  const [followed, setFollowed] = useState<Followed | null>(null);
  const [flowState, setFlowState] = useState<FlowState>(IDLE_FLOW);
  const [loadFailed, setLoadFailed] = useState(false);
  const followedRef = useRef<Followed | null>(null);
  const refreshRoom = useRef(o.refreshRoom);
  refreshRoom.current = o.refreshRoom;
  const ownRefresh = useRef<() => void>(() => {});

  const applyAnswer = useCallback((t: Timed<XidachAnswer>) => {
    const clock = clockOf(t);
    if (!clock) return;
    const next = { serverNow: t.value.serverNow, round: t.value.round, clock };
    followedRef.current = mergeAnswer(followedRef.current, next);
    setFollowed(followedRef.current);
  }, []);
  const applyMine = useCallback((value: MyXidachState, clock: ServerClock) => {
    setMe(value);
    setLoadFailed(false);
    followedRef.current = followMine(followedRef.current, {
      serverNow: value.serverNow,
      clock,
      round: value.round,
      last: value.last,
    });
    setFollowed(followedRef.current);
  }, []);

  const own = useMemo(
    () =>
      createBattleSync<MyXidachState>({
        read: (signal) => api.mine(signal),
        wakeAt: (s) => nextWake(s.round),
        margin: OWN_MARGIN_MS,
        perfNow: () => performance.now(),
        isVisible: () => document.visibilityState === "visible",
        onValue: applyMine,
        onError: () => setLoadFailed(true),
      }),
    [api, applyMine],
  );
  ownRefresh.current = own.refresh;
  const flow = useMemo(
    () =>
      createRoundFlow({
        api,
        newId: () => crypto.randomUUID(),
        current: () => followedRef.current?.round ?? null,
        onRound: applyAnswer,
        onMine: (t) => {
          const clock = clockOf(t);
          if (clock) applyMine(t.value, clock);
        },
        onShow: (roundId) => setIntent({ kind: "round", roundId }),
        onClose: (roundId) =>
          setIntent((prev) => (prev?.kind === "round" && prev.roundId === roundId ? null : prev)),
        onStale: () => {
          refreshRoom.current();
          ownRefresh.current();
        },
        onChange: setFlowState,
      }),
    [api, applyAnswer, applyMine],
  );

  const known = followed?.round ?? null;
  const liveRound = known && isLiveRound(known.status) ? known : null;
  const formRoom = intent && intent.kind !== "round" ? intent.roomId : null;
  const roomRead = intent?.kind === "bet" && o.room?.roomId === intent.roomId ? o.room : null;
  const sheet = sheetFor({ intent, me, followed: known, room: roomRead?.state ?? null });
  const loading = sheet.kind === "loading";
  const active =
    !o.superAdmin && (me === null || liveRound !== null || formRoom !== null || loading);
  const pollMs =
    ownPollMs({
      live: o.live,
      roomId: o.roomId,
      battleRoomId: liveRound?.roomId ?? null,
      stakeSheet: formRoom !== null,
    }) ?? (liveRound || loading ? SAFETY_POLL_MS : null);

  useEffect(() => {
    own.setPoll(pollMs);
  }, [own, pollMs]);
  useEffect(() => {
    if (!active) return;
    own.start();
    return () => own.stop();
  }, [own, active]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") own.visible();
    };
    const onShow = () => own.refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
    };
  }, [own]);
  // Leaving the check-in page closes a waiting sheet. Closing the tab sends nothing (GAM-15).
  useEffect(() => {
    flow.attach();
    return () => flow.dispose();
  }, [flow]);
  // Walking sends no `xidach` signal, and `betCap` depends on the position.
  useEffect(() => {
    if (o.near) refreshRoom.current();
  }, [o.near]);

  // A form whose member is in a round follows that round.
  const showId =
    formRoom !== null &&
    (sheet.kind === "waiting" || sheet.kind === "play" || sheet.kind === "result")
      ? sheet.round.id
      : null;
  useEffect(() => {
    if (showId === null) return;
    flow.reset();
    setIntent({ kind: "round", roundId: showId });
  }, [showId, flow]);

  /** Whether closing the sheet cancels the round; the waiting sheet says which. */
  const closeCancels =
    sheet.kind === "waiting" && isEmptyOwnRound(sheet.round) && !flowState.failure;
  /**
   * Closes the sheet; a waiting sheet without a bet cancels first and closes with the answer. After a refused cancel it
   * just closes, so the sheet can always be left.
   */
  const close = () => {
    if (closeCancels && flow.busy() !== "cancel") {
      void flow.cancel(sheet.round.id);
      return;
    }
    flow.sheetClosed();
    setIntent(null);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  // Another room is shown: the open and bet sheets close, never the sheet of an own round.
  useEffect(() => {
    if (formRoom !== null && formRoom !== o.roomId) closeRef.current();
  }, [formRoom, o.roomId]);

  const read = o.room?.roomId === o.roomId ? o.room.state : null;
  // A round just cancelled is gone before the next room read, so the button is back as the sheet closes.
  const shownRoom =
    read?.round && known?.status === "cancelled" && known.id === read.round.id
      ? { ...read, round: null }
      : read;
  const button = tableButton({
    near: o.near,
    superAdmin: o.superAdmin,
    ownLive: liveRound !== null,
    room: shownRoom,
  });
  const show = (next: SheetIntent) => {
    flow.reset();
    setIntent(next);
    own.refresh();
  };
  const press = () => {
    if (o.roomId === null || !button) return;
    if (button === "open") return show({ kind: "open", roomId: o.roomId });
    const round = shownRoom?.round;
    if (!round) return;
    show({ kind: "bet", roomId: o.roomId, roundId: round.id });
    refreshRoom.current();
  };

  return {
    sheet,
    flow: flowState,
    /** The clock of the answer the sheet's round comes from. */
    clock: (sheet.kind === "bet" ? roomRead?.clock : followed?.clock) ?? null,
    /** The last own read failed: a loading sheet offers to try again. */
    loadFailed,
    button,
    press,
    close,
    closeCancels,
    /** "Go to your round", after a refusal because of it. */
    openIt:
      formRoom !== null && flowState.failure?.code === "already_playing" && liveRound
        ? () => show({ kind: "round", roundId: liveRound.id })
        : null,
    /** An own round is live and its sheet is closed. */
    chip:
      liveRound && !intent
        ? {
            deadlineAt: liveRound.deadlineAt,
            clock: followed!.clock,
            press: () => show({ kind: "round", roundId: liveRound.id }),
          }
        : null,
    submitOpen: (i: Omit<OpenRoundInput, "requestId" | "roomId">) => {
      if (intent?.kind === "open") void flow.open({ ...i, roomId: intent.roomId });
    },
    submitBet: (bet: number) => {
      if (intent?.kind === "bet") void flow.bet(intent.roundId, bet);
    },
    deal: () => {
      if (sheet.kind === "waiting") void flow.deal(sheet.round.id);
    },
    cancel: () => {
      if (sheet.kind === "waiting") void flow.cancel(sheet.round.id);
    },
    retry: own.refresh,
    /** An `xidach` signal or `ready`. */
    refresh: own.refresh,
  };
}

export type Xidach = ReturnType<typeof useXidach>;
