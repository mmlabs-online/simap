"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clockFrom, msUntil, serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import { ownChairIndex, type OwnChair } from "@/lib/xidach/chairs";
import type { OpenRoundInput } from "@/lib/validate/xidach";
import {
  autoOpen,
  chipRound,
  followMine,
  isLiveRound,
  mergeAnswer,
  nextWake,
  opening,
  ownHand,
  playedByServer,
  sheetFor,
  tableButton,
  turnOf,
  unfollowedRound,
  type SheetIntent,
} from "@/lib/xidach/sheet";
import type { MyXidachState, RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { Timed } from "../pet-battle/battle-api";
import { createBattleSync, ownPollMs } from "../pet-battle/battle-sync";
import { createRoundFlow, flowFor, IDLE_FLOW, isEmptyOwnRound, type FlowState } from "./round-flow";
import { isBusy, isPanel } from "./panel-rules";
import { createRoundPlay, IDLE_PLAY, type PlayState } from "./round-play";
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

/** A dialog is open, or the member is typing and the sheet would be one: it must not open over that. */
function isBusyHere(panel: boolean): boolean {
  const field = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
  return isBusy({
    modal: document.querySelector("dialog[open]") !== null,
    field: document.activeElement?.matches(field) === true,
    panel,
  });
}

/** A moment at which the sheet would have opened by itself. */
export type Missed = { roundId: string; moment: "dealt" | "turn" | "result" };

/**
 * The member's own side of xì dách on the check-in page (GAM-16): the own state, what the sheet shows, the table button
 * and the page events. `/me` is read once per page load, then while an own round is live or a form is open, and when the
 * room read shows a round of the viewer's that is not followed. A D86 account reads nothing.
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
    /** The page has a place for the panel: a wide screen. An own round is then no dialog. */
    panel?: boolean;
    /** Returns the number of the first room read sent from now on. */
    refreshRoom: () => number;
    /** This tab's open or bet was accepted and the member has a chair (GAM-16). Once per round. */
    onAccepted?: (chair: OwnChair) => void;
  },
) {
  const [intent, setIntent] = useState<SheetIntent | null>(null);
  const [me, setMe] = useState<MyXidachState | null>(null);
  const [followed, setFollowed] = useState<Followed | null>(null);
  const [flowState, setFlowState] = useState<FlowState>(IDLE_FLOW);
  const [loadFailed, setLoadFailed] = useState(false);
  const [playState, setPlayState] = useState<PlayState>(IDLE_PLAY);
  /** Results the member has closed: they have no chip any more. */
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set<string>());
  const [missed, setMissed] = useState<Missed | null>(null);
  /** Counts what the member opened: the panel then takes the focus. */
  const [byHand, setByHand] = useState(0);
  /** The round whose panel is folded. */
  const [foldedId, setFoldedId] = useState<string | null>(null);
  const panelRef = useRef(false);
  panelRef.current = o.panel === true;
  const opened = useRef(new Set<string>());
  const mineClock = useRef<ServerClock | null>(null);
  const followedRef = useRef<Followed | null>(null);
  const refreshRoom = useRef(o.refreshRoom);
  refreshRoom.current = o.refreshRoom;
  const ownRefresh = useRef<() => void>(() => {});
  const onAccepted = useRef(o.onAccepted);
  onAccepted.current = o.onAccepted;

  /** The round whose own hand the server was seen to play. */
  const [serverPlayed, setServerPlayed] = useState<string | null>(null);
  const follow = useCallback((next: Followed | null) => {
    if (next && playedByServer(followedRef.current, next)) setServerPlayed(next.round.id);
    followedRef.current = next;
    setFollowed(next);
  }, []);
  const applyAnswer = useCallback(
    (t: Timed<XidachAnswer>) => {
      const clock = clockOf(t);
      if (!clock) return;
      const next = { serverNow: t.value.serverNow, round: t.value.round, clock };
      follow(mergeAnswer(followedRef.current, next));
    },
    [follow],
  );
  const applyMine = useCallback(
    (value: MyXidachState, clock: ServerClock) => {
      setMe(value);
      mineClock.current = clock;
      setLoadFailed(false);
      follow(
        followMine(followedRef.current, {
          serverNow: value.serverNow,
          clock,
          round: value.round,
          last: value.last,
        }),
      );
    },
    [follow],
  );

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
        onAccepted: (round) => {
          const now = followedRef.current;
          if (!now) return;
          const latest = now.round.id === round.id ? now.round : round;
          const index = ownChairIndex(latest, serverNowMs(now.clock, performance.now()));
          if (index !== null) onAccepted.current?.({ roomId: latest.roomId, index });
        },
        onClose: (roundId) =>
          setIntent((prev) => (prev?.kind === "round" && prev.roundId === roundId ? null : prev)),
        onStale: () => {
          refreshRoom.current();
          ownRefresh.current();
        },
        onChange: setFlowState,
        isVisible: () => document.visibilityState === "visible",
      }),
    [api, applyAnswer, applyMine],
  );

  const play = useMemo(
    () =>
      createRoundPlay({
        api,
        current: () => followedRef.current?.round ?? null,
        onRound: (t) => {
          // A late answer of an earlier round must not take the place of the one followed now.
          const now = followedRef.current?.round.id;
          if (now === undefined || now === t.value.round.id) applyAnswer(t);
        },
        onMine: (t) => {
          const clock = clockOf(t);
          if (clock) applyMine(t.value, clock);
        },
        onStale: () => ownRefresh.current(),
        onChange: setPlayState,
      }),
    [api, applyAnswer, applyMine],
  );

  const known = followed?.round ?? null;
  const liveRound = known && isLiveRound(known.status) ? known : null;
  const chairIndex = followed
    ? ownChairIndex(followed.round, serverNowMs(followed.clock, performance.now()))
    : null;
  // The reveal ends with no read of its own to redraw: the chair goes with it.
  const [, setRevealOver] = useState(0);
  useEffect(() => {
    if (followed?.round.status !== "finished" || !followed.round.deadlineAt) return;
    const ms = msUntil(followed.round.deadlineAt, followed.clock, performance.now());
    if (!(ms > 0)) return;
    const timer = setTimeout(() => setRevealOver((n) => n + 1), ms + 1);
    return () => clearTimeout(timer);
  }, [followed]);
  const formRoom = intent && intent.kind !== "round" ? intent.roomId : null;
  const roomRead = intent?.kind === "bet" && o.room?.roomId === intent.roomId ? o.room : null;
  const sheet = sheetFor({ intent, me, followed: known, room: roomRead?.state ?? null });
  const loading = sheet.kind === "loading";
  // The room read says the viewer plays in a round this page does not know of: a second tab or device.
  const elsewhere = o.superAdmin
    ? null
    : unfollowedRound(
        o.room?.roomId === o.roomId ? (o.room?.state.round ?? null) : null,
        known?.id ?? null,
      );
  const active =
    !o.superAdmin &&
    (me === null || liveRound !== null || formRoom !== null || loading || elsewhere !== null);
  const pollMs =
    ownPollMs({
      live: o.live,
      roomId: o.roomId,
      battleRoomId: liveRound?.roomId ?? null,
      stakeSheet: formRoom !== null,
    }) ?? (liveRound || loading || elsewhere !== null ? SAFETY_POLL_MS : null);

  useEffect(() => {
    own.setPoll(pollMs);
  }, [own, pollMs]);
  // Once per new round or phase, never per bet or draw. Before the start below, which reads by itself.
  useEffect(() => {
    if (elsewhere !== null) own.refresh();
  }, [own, elsewhere]);
  useEffect(() => {
    if (!active) return;
    own.start();
    return () => own.stop();
  }, [own, active]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      own.visible();
      flow.visible();
    };
    const onShow = () => own.refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onShow);
    };
  }, [own, flow]);
  useEffect(() => {
    play.attach();
    setPlayState(IDLE_PLAY);
    return () => play.dispose();
  }, [play]);
  // Draw and Stand as they are on screen: a press just after they change is not meant for them.
  const buttons =
    sheet.kind === "play" && turnOf(sheet.round) === "act"
      ? `${sheet.round.id}:${sheet.round.status}:${ownHand(sheet.round)?.cardCount}`
      : null;
  useLayoutEffect(() => play.offer(buttons), [play, buttons]);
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

  // The own round's sheet opens by itself at the deal, the banker's turn and the result, each once.
  const intentRef = useRef(intent);
  intentRef.current = intent;
  useEffect(() => {
    const key = autoOpen(known, opened.current);
    if (!known || !key) return;
    opened.current.add(key);
    const how = opening(intentRef.current, known, isBusyHere(panelRef.current));
    if (how === "none") return;
    if (how === "tell") {
      const moment = key.slice(key.lastIndexOf(":") + 1) as Missed["moment"];
      setMissed({ roundId: known.id, moment });
      return;
    }
    flow.reset();
    setIntent({ kind: "round", roundId: known.id });
  }, [known, flow]);
  // A round dropped with nothing left to show closes its sheet, which would otherwise load for ever.
  const dropped = intent?.kind === "round" && followed === null && me !== null;
  useEffect(() => {
    if (dropped) setIntent(null);
  }, [dropped]);
  // A newer own round takes the place of the one whose sheet is open.
  const liveId = liveRound?.id ?? null;
  useEffect(() => {
    if (liveId === null) return;
    setIntent((prev) =>
      prev?.kind === "round" && prev.roundId !== liveId ? { kind: "round", roundId: liveId } : prev,
    );
  }, [liveId]);

  const shownFlow = flowFor(flowState, {
    roomId: formRoom,
    roundId: sheet.kind === "bet" ? sheet.round.id : null,
  });
  /** The result on screen is read once the member leaves it. */
  const leaveResult = () => {
    if (sheet.kind !== "result") return;
    const { id } = sheet.round;
    setClosed((prev) => new Set(prev).add(id));
  };

  /** Whether closing the sheet cancels the round; the waiting sheet says which. */
  const closeCancels =
    sheet.kind === "waiting" && isEmptyOwnRound(sheet.round) && !shownFlow.failure;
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
    leaveResult();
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
    leaveResult();
    setMissed(null);
    setByHand((n) => n + 1);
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

  const chip = intent ? null : chipRound(known, closed);
  const last = me?.last?.status === "finished" ? me.last : null;
  /** The result of the last round, for a member who was away for its reveal. */
  const showLast = () => {
    if (!me || !last || !mineClock.current) return;
    followedRef.current = { serverNow: me.serverNow, round: last, clock: mineClock.current };
    setFollowed(followedRef.current);
    opened.current.add(`${last.id}:result`);
    show({ kind: "round", roundId: last.id });
  };

  // The result is shown in full: the fold ends where the round does (GAM-15).
  const folds = sheet.kind === "waiting" || sheet.kind === "play";

  return {
    sheet,
    /** The sheet is the panel, not a dialog. */
    asPanel: isPanel(o.panel === true, intent?.kind, sheet.kind),
    folded: folds && foldedId === sheet.round.id,
    setFolded: (folded: boolean) => {
      if (folds) setFoldedId(folded ? sheet.round.id : null);
    },
    byHand,
    flow: shownFlow,
    play: {
      ...playState,
      timedOut:
        sheet.kind === "play" || sheet.kind === "result"
          ? [playState.timedOut, serverPlayed].includes(sheet.round.id)
            ? sheet.round.id
            : null
          : null,
    },
    /** The clock of the answer the sheet's round comes from. */
    clock: (sheet.kind === "bet" ? roomRead?.clock : followed?.clock) ?? null,
    /** The last own read failed: a loading sheet offers to try again. */
    loadFailed,
    button,
    /** The member's chair in their round while it runs or is in its reveal (GAM-16). */
    chair:
      followed && chairIndex !== null ? { roomId: followed.round.roomId, index: chairIndex } : null,
    press,
    close,
    closeCancels,
    /** "Go to your round", after a refusal because of it. */
    openIt:
      formRoom !== null && shownFlow.failure?.code === "already_playing" && liveRound
        ? () => show({ kind: "round", roundId: liveRound.id })
        : null,
    /** An own round is live, or its result not yet closed, and its sheet is closed. */
    chip: chip
      ? {
          result: chip.status === "finished",
          deadlineAt: chip.status === "finished" ? null : chip.deadlineAt,
          clock: followed!.clock,
          press: () => show({ kind: "round", roundId: chip.id }),
        }
      : null,
    /** Set while the chip stands in for a sheet that could not open by itself. */
    missed: chip && missed?.roundId === chip.id ? missed.moment : null,
    showLast: last ? showLast : null,
    draw: (cardCount: number) => {
      if (sheet.kind === "play") void play.draw(sheet.round.id, cardCount);
    },
    stand: () => {
      if (sheet.kind === "play") void play.stand(sheet.round.id);
    },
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
