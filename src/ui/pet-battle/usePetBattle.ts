"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clockFrom, type ServerClock } from "@/lib/lottery/clock";
import {
  arenaButton,
  isLive,
  mergeAnswer,
  mergeBattle,
  nextBattleWake,
  resumeIntent,
  sheetFor,
  type SheetIntent,
} from "@/lib/pet-battle/sheet";
import type {
  BattleAnswer,
  FighterBattle,
  MyBattleState,
  RoomBattleState,
} from "@/lib/pet-battle/view";
import type { BattleApi, Timed } from "./battle-api";
import { createBattleFlow, IDLE_FLOW, type FlowState } from "./battle-flow";
import { createBattleSync, createEndReader, ownPollMs } from "./battle-sync";

/** Fighters read soon after a boundary: a result shows for 2 s only. */
const OWN_MARGIN_MS = 250;

type Followed = { serverNow: string; battle: FighterBattle; clock: ServerClock };

const clockOf = (t: Timed<{ serverNow: string }>): ServerClock | null =>
  clockFrom({
    serverNow: t.value.serverNow,
    sentAtPerf: t.sentAtPerf,
    receivedAtPerf: t.receivedAtPerf,
  });

/**
 * The member's own side of pet battles on the check-in page (GAM-09, GAM-11): the own state, what the sheet shows,
 * the arena button and the page events. `/me` is read once per page load, then while a battle is live or a stake sheet
 * is open. A D86 account reads nothing.
 */
export function usePetBattle(
  api: BattleApi,
  o: {
    /** The shown room. */
    roomId: string | null;
    superAdmin: boolean;
    /** The signal stream of the shown room is up. */
    live: boolean;
    /** The room read of the shown room (`useRoomBattle`). */
    room: RoomBattleState | null;
    /** The own character is by the arena of the room it is checked in to. */
    near: boolean;
    refreshRoom: () => void;
  },
) {
  const [intent, setIntent] = useState<SheetIntent | null>(null);
  const [me, setMe] = useState<MyBattleState | null>(null);
  const [followed, setFollowed] = useState<Followed | null>(null);
  const [flowState, setFlowState] = useState<FlowState>(IDLE_FLOW);
  const [loadFailed, setLoadFailed] = useState(false);
  const followedRef = useRef<Followed | null>(null);
  const resumed = useRef(false);
  const refreshRoom = useRef(o.refreshRoom);
  refreshRoom.current = o.refreshRoom;
  const ownRefresh = useRef(() => {});

  const apply = useCallback((next: Followed) => {
    followedRef.current = mergeBattle(followedRef.current, next);
    setFollowed(followedRef.current);
  }, []);
  const applyAnswer = useCallback((t: Timed<BattleAnswer>) => {
    const clock = clockOf(t);
    if (!clock) return;
    const next = { serverNow: t.value.serverNow, battle: t.value.battle, clock };
    followedRef.current = mergeAnswer(followedRef.current, next);
    setFollowed(followedRef.current);
  }, []);
  const readEnd = useMemo(
    () =>
      createEndReader({
        read: (id) => api.one(id),
        stillLive: (id) => {
          const b = followedRef.current?.battle;
          return b?.id === id && isLive(b.status);
        },
        onAnswer: applyAnswer,
      }),
    [api, applyAnswer],
  );
  const applyMine = useCallback(
    (value: MyBattleState, clock: ServerClock) => {
      setMe(value);
      setLoadFailed(false);
      if (!resumed.current) {
        resumed.current = true;
        const resume = resumeIntent(value);
        if (resume) setIntent((prev) => prev ?? resume);
      }
      const prev = followedRef.current?.battle;
      if (value.battle) apply({ serverNow: value.serverNow, battle: value.battle, clock });
      // A followed battle that left the own read: ask how it ended.
      else if (prev && isLive(prev.status)) readEnd(prev.id);
    },
    [apply, readEnd],
  );

  const own = useMemo(
    () =>
      createBattleSync<MyBattleState>({
        read: (signal) => api.mine(signal),
        wakeAt: (s) => nextBattleWake(s.battle),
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
      createBattleFlow({
        api,
        newId: () => crypto.randomUUID(),
        current: () => followedRef.current?.battle ?? null,
        onBattle: applyAnswer,
        onMine: (t) => {
          const clock = clockOf(t);
          if (clock) applyMine(t.value, clock);
        },
        onShow: (matchId) => setIntent({ kind: "match", matchId }),
        onStale: () => {
          refreshRoom.current();
          ownRefresh.current();
        },
        onChange: setFlowState,
      }),
    [api, applyAnswer, applyMine],
  );

  const known =
    followed && !flowState.cancelling.includes(followed.battle.id) ? followed.battle : null;
  const liveBattle = known && isLive(known.status) ? known : null;
  const sheet = sheetFor({ intent, me, followed: known, room: o.room });
  const stakeSheet = intent?.kind === "open" || intent?.kind === "accept";
  const active = !o.superAdmin && (me === null || liveBattle !== null || stakeSheet);
  const pollMs = ownPollMs({
    live: o.live,
    roomId: o.roomId,
    battleRoomId: liveBattle?.roomId ?? null,
    stakeSheet,
  });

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
    const onHide = () => flow.pagehide();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("pagehide", onHide);
    };
  }, [own, flow]);
  // Leaving the check-in page closes a waiting sheet. Never from the sheet's own cleanup.
  useEffect(() => () => flow.dispose(), [flow]);

  // A stake sheet whose battle now exists follows that match.
  const showId =
    stakeSheet && (sheet.kind === "waiting" || sheet.kind === "started")
      ? sheet.battle.id
      : intent?.kind === "accept" && known?.id === intent.matchId
        ? intent.matchId
        : null;
  useEffect(() => {
    if (showId !== null) setIntent({ kind: "match", matchId: showId });
  }, [showId]);

  /** Closes the sheet; a waiting sheet cancels its challenge. */
  const close = () => {
    if (sheet.kind === "waiting") void flow.cancel(sheet.battle.id);
    else flow.sheetClosed();
    flow.reset();
    setIntent(null);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  // Another room is shown: the open and accept sheets close, never a waiting one.
  const stakeRoom = stakeSheet ? intent.roomId : null;
  useEffect(() => {
    if (stakeRoom !== null && stakeRoom !== o.roomId) closeRef.current();
  }, [stakeRoom, o.roomId]);

  const room =
    o.room?.battle && flowState.cancelling.includes(o.room.battle.id)
      ? { ...o.room, battle: null }
      : o.room;
  const button = arenaButton({
    near: o.near,
    superAdmin: o.superAdmin,
    room,
    ownLive: liveBattle !== null,
  });
  const show = (next: SheetIntent) => {
    flow.reset();
    setIntent(next);
    own.refresh();
  };
  const press = () => {
    if (o.roomId === null) return;
    if (button === "accept" && room?.battle) {
      show({ kind: "accept", roomId: o.roomId, matchId: room.battle.id });
    } else if (button === "battle") show({ kind: "open", roomId: o.roomId });
  };
  const openIt =
    stakeSheet && flowState.failure?.code === "already_in_battle" && liveBattle
      ? () => show({ kind: "match", matchId: liveBattle.id })
      : null;

  return {
    sheet,
    flow: flowState,
    clock: followed?.clock ?? null,
    loadFailed: loadFailed && me === null,
    button,
    press,
    close,
    openIt,
    /** The own battle is live and its sheet is closed. */
    chip: liveBattle && !intent ? () => show({ kind: "match", matchId: liveBattle.id }) : null,
    submitOpen: (stake: number) => {
      if (intent?.kind === "open") void flow.open(intent.roomId, stake);
    },
    submitAccept: () => {
      if (intent?.kind === "accept") void flow.accept(intent.matchId);
    },
    retry: own.refresh,
    /** A `battle` signal or `ready`. */
    refresh: own.refresh,
  };
}

export type PetBattle = ReturnType<typeof usePetBattle>;
