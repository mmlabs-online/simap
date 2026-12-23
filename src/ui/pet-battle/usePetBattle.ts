"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clockFrom, type ServerClock } from "@/lib/lottery/clock";
import {
  arenaButton,
  endedIntent,
  isLive,
  mergeAnswer,
  mergeBattle,
  nextBattleWake,
  resumeIntent,
  sheetFor,
  withoutCancelled,
  type SheetIntent,
} from "@/lib/pet-battle/sheet";
import type {
  BattleAnswer,
  FighterBattle,
  MyBattleState,
  RoomBattleState,
} from "@/lib/pet-battle/view";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { GoNear } from "@/lib/sprites/move-input";
import { createApproach, type ApproachNotice, type ApproachWorld } from "./arena-approach";
import type { BattleApi, Timed } from "./battle-api";
import { createBattleFlow, IDLE_FLOW, type FlowState } from "./battle-flow";
import { createBattleSync, createEndReader, ownPollMs } from "./battle-sync";
import { createPlayFlow, IDLE_PLAY, type PlayState } from "./play-flow";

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
    /** Returns the number of the first room read sent from now on. */
    refreshRoom: () => number;
    /** The number of the read `room` comes from; null while unknown. */
    roomReadNo: number | null;
    /** Checked in to the shown room. */
    here: boolean;
    seatId: ApproachWorld["seatId"];
    /** The own character's drawn tile. */
    ownTile: ApproachWorld["tile"];
    /** The version of the shown room's map; null while it is not loaded. */
    layoutKey: number | null;
    /** The shown map has an arena. */
    arena: boolean;
    /** Walks the own character to the arena; null while the map cannot. */
    walk: () => GoNear | null;
    /** Sends a position write. */
    send: (w: PositionWrite) => void;
  },
) {
  const [asked, setIntent] = useState<SheetIntent | null>(null);
  const [me, setMe] = useState<MyBattleState | null>(null);
  const [followed, setFollowed] = useState<Followed | null>(null);
  const [flowState, setFlowState] = useState<FlowState>(IDLE_FLOW);
  const [loadFailed, setLoadFailed] = useState(false);
  const [playState, setPlayState] = useState<PlayState>(IDLE_PLAY);
  const intent = withoutCancelled(asked, flowState.cancelling);
  /** Matches that have had a sheet, that ran while the page was open, and whose result was closed. */
  const seen = useRef(new Set<string>());
  const ran = useRef(new Set<string>());
  const closedResults = useRef(new Set<string>());
  const followedRef = useRef<Followed | null>(null);
  const resumed = useRef(false);
  const refreshRoom = useRef(o.refreshRoom);
  refreshRoom.current = o.refreshRoom;
  const ownRefresh = useRef(() => {});
  const latest = useRef(o);
  latest.current = o;
  const showRef = useRef<(next: SheetIntent) => void>(() => {});
  const [notice, setNotice] = useState<ApproachNotice | null>(null);
  const approach = useMemo(
    () =>
      createApproach({
        send: (w) => latest.current.send(w),
        onOpen: (roomId, matchId) => showRef.current({ kind: "accept", roomId, matchId }),
        refresh: () => refreshRoom.current(),
        onChange: setNotice,
      }),
    [],
  );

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
      const resume = resumeIntent(value, { first: !resumed.current, seen: seen.current });
      resumed.current = true;
      if (resume) setIntent((prev) => prev ?? resume);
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

  const play = useMemo(
    () =>
      createPlayFlow({
        api,
        current: () => followedRef.current,
        perfNow: () => performance.now(),
        onBattle: applyAnswer,
        onStale: () => {
          refreshRoom.current();
          ownRefresh.current();
        },
        onChange: setPlayState,
      }),
    [api, applyAnswer],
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
      // A hidden page gives the walk to the arena up: no sheet appears later (D248).
      else approach.drop();
    };
    const onShow = () => own.refresh();
    const onHide = () => {
      approach.drop();
      flow.pagehide();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("pagehide", onHide);
    };
  }, [own, flow, approach]);
  // Leaving the check-in page closes a waiting sheet. Never from the sheet's own cleanup.
  useEffect(() => () => flow.dispose(), [flow]);
  useEffect(() => () => play.stop(), [play]);
  useEffect(() => {
    if (asked !== intent) setIntent(intent);
  }, [asked, intent]);
  useEffect(() => {
    if (intent && intent.kind !== "open") seen.current.add(intent.matchId);
  }, [intent]);
  // A hidden match that ends opens its result once (battles send no notification, OQ-355).
  useEffect(() => {
    const b = followed?.battle;
    if (!b) return;
    if (b.status === "running") ran.current.add(b.id);
    const next = endedIntent(b, { intent, ran: ran.current, closed: closedResults.current });
    if (next) setIntent(next);
  }, [followed, intent]);

  // A stake sheet whose battle now exists follows that match.
  const showId =
    stakeSheet && (sheet.kind === "waiting" || sheet.kind === "match" || sheet.kind === "result")
      ? sheet.battle.id
      : intent?.kind === "accept" && known?.id === intent.matchId
        ? intent.matchId
        : null;
  useEffect(() => {
    if (showId !== null) setIntent({ kind: "match", matchId: showId });
  }, [showId]);

  /** Closes the sheet; a waiting sheet cancels its challenge. A running match goes on. */
  const close = () => {
    if (sheet.kind === "waiting") void flow.cancel(sheet.battle.id);
    else flow.sheetClosed();
    if (sheet.kind === "result") closedResults.current.add(sheet.battle.id);
    play.keepFighting();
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
    here: o.here,
    superAdmin: o.superAdmin,
    room,
    ownLive: liveBattle !== null,
  });
  const show = (next: SheetIntent) => {
    flow.reset();
    setIntent(next);
    own.refresh();
  };
  showRef.current = show;
  useEffect(() => {
    approach.update({
      roomId: o.roomId,
      here: o.here,
      seatId: o.seatId,
      layoutKey: o.layoutKey,
      arena: o.arena,
      tile: o.ownTile,
      room,
      readNo: o.roomReadNo,
      ownLive: liveBattle !== null,
      sheetOpen: intent !== null,
    });
  });
  const press = () => {
    if (o.roomId === null) return;
    if (button === "battle") return show({ kind: "open", roomId: o.roomId });
    if (!button || !room?.battle || approach.active()) return;
    const matchId = room.battle.id;
    // A near member whose last position write failed sends it again first: the server may have them far away.
    if (button === "accept" && !approach.failed()) {
      return show({ kind: "accept", roomId: o.roomId, matchId });
    }
    const went = o.walk();
    if (went?.ok) approach.start({ roomId: o.roomId, matchId, tile: went.tile });
    else approach.fail(went?.reason === "no_spot" ? "no_spot" : "failed");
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
    play: playState,
    choose: play.choose,
    askGiveUp: play.askGiveUp,
    keepFighting: play.keepFighting,
    confirmGiveUp: play.confirmGiveUp,
    /** What the walk to the arena says; null = nothing. */
    notice,
    /** The own character was given a destination; `accepted`: the server already has it (another tab's). */
    moved: approach.moved,
    written: approach.written,
    refused: approach.refused,
    /** A `battle` signal or `ready`. */
    refresh: own.refresh,
  };
}

export type PetBattle = ReturnType<typeof usePetBattle>;
