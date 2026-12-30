"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPostTokenSource } from "@/lib/chat/post-token";
import { drawCard, newDeck, playTimeout, settle, type Card } from "@/lib/xidach/rules";
import type { RoundRecord } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult } from "@/ui/pet-battle/battle-api";
import * as fx from "@/ui/xidach/xidach-fixtures";
import type { QuickChat } from "@/ui/xidach/quick-lines";
import type { XidachApi } from "@/ui/xidach/table-api";
import { useRoomXidach } from "@/ui/xidach/useRoomXidach";
import { useXidach } from "@/ui/xidach/useXidach";
import { XidachHost } from "@/ui/xidach/XidachHost";
import { Button } from "@/ui/Button";
import { xidachSheetCopy } from "@/ui/copy/xidach";
import { REVEAL_MS } from "@/lib/xidach/round";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";

const fail = (code: string, status: number | null, extra = {}): BattleFailure => ({
  ok: false,
  code,
  status,
  ...extra,
});

/** The states seen by Lan, the banker. */
const BANKER_STATES = [
  "waiting",
  "waiting-bets",
  "open",
  "chip",
  "refusal",
  "lost",
  "play-banker",
  "banker-turn",
  "banker-win",
  "banker-even",
  "last",
];
const viewerOf = (state: string): string =>
  BANKER_STATES.includes(state) ? fx.LAN.memberId : fx.MINH.memberId;

/** The states whose sheet opens by itself. */
const DEALT: Record<string, Parameters<typeof fx.dealtFixture>[0]> = {
  play: {},
  "play-banker": { players: 6 },
  "play-7": { players: 6, mine: ["2S", "3H", "4D", "5C"] },
  stood: { players: 6, ended: true },
  "under-16": { mine: ["9S", "3H"] },
  quac: { mine: ["9S", "7H", "KD"] },
  "ngu-linh": { mine: ["2S", "3H", "4D", "5C", "AS"] },
  special: { mine: ["AS", "KH"] },
  "banker-turn": { players: 6, status: "banker", left: 24 },
  drawing: { players: 6, status: "banker", left: 24 },
  win: { status: "finished", mine: ["10S", "KH"] },
  lose: { status: "finished", mine: ["9S", "7H"] },
  tie: { status: "finished", mine: ["10S", "8H"] },
  "banker-win": { status: "finished", players: 6 },
  "reveal-7": { status: "finished", players: 6, mine: ["2S", "3H", "4D", "5C", "AS"] },
  "last-seconds": { left: 10 },
  "lose-5": { status: "finished", mine: ["2S", "3H", "4D", "5C", "KS"] },
  "banker-even": { status: "finished", mine: ["10S", "8H"] },
  "nobody-drew": { status: "finished", players: 6, banker: ["AD", "KC"], mine: ["9S", "7H"] },
};

function startRecord(state: string): RoundRecord | null {
  if (DEALT[state]) return fx.dealtFixture(DEALT[state]);
  switch (state) {
    case "last":
      // Its reveal is long over.
      return {
        ...fx.dealtFixture({ status: "finished", players: 6 }),
        endedAt: Date.parse(fx.FIXTURE_NOW) - 3_600_000,
      };
    case "flow":
      return fx.recordFixture([{ ...fx.BINH, bet: 10 }]);
    case "bet":
    case "busy":
    case "ended":
      return fx.recordFixture([{ ...fx.BINH, bet: 10 }]);
    case "bet-no-cap":
      return fx.recordFixture();
    case "bank-used":
      return fx.recordFixture([], { bank: 40 });
    case "waiting":
    case "chip":
      return fx.recordFixture();
    case "waiting-bets":
      return fx.recordFixture(fx.TWO_BETS);
    case "waiting-player":
      return fx.recordFixture([...fx.TWO_BETS, { ...fx.MINH, bet: 10 }], { bank: 200 });
    default:
      return null;
  }
}

/**
 * A made-up server for one demo state. Every write is listed on `window.xidachCalls`; `window.xidachJoin()` makes
 * another member bet, `window.xidachStart()` deals the round and `window.xidachTurn()` starts the banker's turn (the
 * last two only move the made-up server).
 */
export function demoApi(state: string, signal: () => void) {
  const viewer = viewerOf(state);
  const startedAt = performance.now();
  const clock = () => Date.parse(fx.FIXTURE_NOW) + (performance.now() - startedAt);
  const serverNow = () => new Date(clock()).toISOString();
  const answer = <T,>(value: T): BattleResult<T> => {
    const now = performance.now();
    return { ok: true, value: { value, sentAtPerf: now, receivedAtPerf: now } };
  };
  const log = (call: string) => {
    const w = window as unknown as { xidachCalls?: string[] };
    (w.xidachCalls ??= []).push(call);
  };
  let record = startRecord(state);
  let lost = state === "lost" ? 1 : 0;
  let busy = state === "busy" ? 1 : 0;
  const revealOver = () => record?.status === "finished" && clock() >= record.endedAt! + REVEAL_MS;
  const mineRound = () =>
    record &&
    record.status !== "cancelled" &&
    !revealOver() &&
    (record.banker.memberId === viewer || record.hands.some((h) => h.memberId === viewer))
      ? fx.viewFixture(viewer, record)
      : null;

  // The `flow` state plays one round: a fixed deck, Bình stands at once, the banker draws as the server would.
  let deck: Card[] = newDeck().filter((c) => !["9S", "7H", "10H", "6S", "10C", "5D"].includes(c));
  deck = ["3C", "2D", ...deck.filter((c) => c !== "3C" && c !== "2D")];
  const hand = (cards: Card[]) => ({ cardCount: cards.length, cards });
  const patch = (next: Partial<RoundRecord>) => {
    record = { ...record!, ...next };
    signal();
  };
  const dealIt = () =>
    patch({
      status: "players",
      deadlineAt: clock() + 40_000,
      banker: { ...fx.LAN, ...hand(["10C", "5D"]) },
      hands: record!.hands.map((h) => ({
        ...h,
        ...hand(h.memberId === viewer ? ["9S", "3H"] : ["10H", "8S"]),
        ended: h.memberId !== viewer,
      })),
    });
  const revealIt = () => {
    const banker = playTimeout(record!.banker.cards!, deck).cards;
    patch({
      status: "finished",
      deadlineAt: null,
      endedAt: clock(),
      banker: { ...fx.LAN, ...hand(banker) },
      hands: record!.hands.map((h) => {
        const s = settle(h.cards!, banker, h.bet);
        return { ...h, ended: true, result: s.result, amount: s.delta };
      }),
    });
  };
  const own = () => answer({ serverNow: serverNow(), round: fx.viewFixture(viewer, record!) });
  const add = (p: { memberId: string; name: string; bet: number }) => {
    const r = record!;
    record = fx.recordFixture([...r.hands.map((h) => ({ ...h, bet: h.bet })), p], {
      bank: r.bank,
      minBet: r.minBet,
      maxBet: r.maxBet,
      deadlineAt: r.deadlineAt,
    });
  };
  const api: XidachApi = {
    room: async () =>
      answer({
        ...fx.roomStateFixture,
        serverNow: serverNow(),
        round:
          record && record.status !== "cancelled" && !revealOver()
            ? fx.viewFixture(viewer, record, state !== "bet-no-cap")
            : null,
      }),
    mine: async () =>
      answer({
        ...fx.myStateFixture,
        serverNow: serverNow(),
        round: mineRound(),
        ...((record?.status === "cancelled" || revealOver()) && {
          last: fx.viewFixture(viewer, record!),
        }),
      }),
    open: async (i) => {
      log(`open ${i.requestId} ${i.minBet}-${i.maxBet} bank ${i.bank}`);
      if (state === "refusal") return fail("too_far", 422);
      if (lost-- > 0) return fail("unavailable", null);
      record = fx.recordFixture([], {
        minBet: i.minBet,
        maxBet: i.maxBet,
        bank: i.bank,
        deadlineAt: clock() + 60_000,
      });
      return own();
    },
    bet: async (_id, i) => {
      log(`bet ${i.requestId} ${i.bet}`);
      if (busy-- > 0) return fail("unavailable", 503, { retryAfterS: 1 });
      add({ ...fx.MINH, bet: i.bet });
      if (state === "flow") setTimeout(dealIt, 2500);
      return own();
    },
    cancel: async () => {
      log("cancel");
      if (record!.hands.length > 0) return fail("round_has_bets", 409);
      record = { ...record!, status: "cancelled", deadlineAt: null };
      return own();
    },
    deal: async () => {
      log("deal");
      record = { ...record!, status: "players" };
      return own();
    },
    draw: async (_id, cardCount) => {
      log(`draw ${cardCount}`);
      const me = record!.hands.find((h) => h.memberId === viewer);
      const held = me ?? record!.banker;
      if (held.cards!.length === cardCount) {
        const drawn = drawCard(held.cards!, deck);
        deck = drawn.deck;
        record = me
          ? {
              ...record!,
              hands: record!.hands.map((h) => (h === me ? { ...h, ...hand(drawn.cards) } : h)),
            }
          : { ...record!, banker: { ...record!.banker, ...hand(drawn.cards) } };
      }
      return own();
    },
    stand: async () => {
      log("stand");
      if (record!.banker.memberId === viewer) revealIt();
      else {
        record = {
          ...record!,
          status: "banker",
          deadlineAt: clock() + 30_000,
          hands: record!.hands.map((h) => ({ ...h, ended: true })),
        };
        if (state === "flow") setTimeout(revealIt, 3000);
      }
      return own();
    },
  };
  return {
    api,
    join: (bet = 10) => add({ ...fx.BINH, bet }),
    start: () => {
      record = { ...record!, status: "players" };
    },
    turn: () => {
      record = {
        ...record!,
        status: "banker",
        deadlineAt: clock() + 30_000,
        hands: record!.hands.map((h) => ({ ...h, ended: true })),
      };
    },
  };
}

/**
 * A made-up chat for the quick lines. Set `window.xidachQuick` to `lost`, `429`, `refused`, `slow` or `challenge`;
 * `window.xidachAnswer()` answers the challenge. Posts are listed on `window.xidachCalls`.
 */
export function useDemoQuick(onLine: (line: string) => void = () => {}): QuickChat {
  const [challenge, setChallenge] = useState(false);
  const mode = () => (window as unknown as { xidachQuick?: string }).xidachQuick;
  const source = useMemo(() => {
    const made = createPostTokenSource({ onChallenge: setChallenge });
    made.attach({
      start: () => {
        if (mode() === "challenge") made.challenge(true);
        else queueMicrotask(() => made.token("demo"));
      },
    });
    return made;
  }, []);
  useEffect(() => {
    (window as unknown as { xidachAnswer?: () => void }).xidachAnswer = () => source.token("demo");
  }, [source]);
  return {
    post: async (roomId, body) => {
      const w = window as unknown as { xidachCalls?: string[] };
      (w.xidachCalls ??= []).push(`quick ${roomId} ${body}`);
      if (mode() === "slow") await new Promise((r) => setTimeout(r, 6000));
      if (mode() === "lost") return { ok: false, code: "unavailable" };
      if (mode() === "refused") return { ok: false, code: "room_disabled" };
      if (mode() === "429") return { ok: false, code: "too_many_messages", retryAfterS: 10 };
      onLine(body);
      return { ok: true, value: null };
    },
    takeToken: source.take,
    warm: source.warm,
    challenge,
    busy: false,
  };
}

function Demo({ state }: { state: string }) {
  const signalRef = useRef(() => {});
  const demo = useMemo(() => demoApi(state, () => signalRef.current()), [state]);
  const room = useRoomXidach(demo.api, fx.FIXTURE_ROOM_ID, { active: true, live: true });
  const xidach = useXidach(demo.api, {
    roomId: fx.FIXTURE_ROOM_ID,
    superAdmin: false,
    live: true,
    room: room.snapshot,
    near: true,
    refreshRoom: room.refresh,
  });
  // As a signal from the server: both reads again.
  const signal = () => {
    room.refresh();
    xidach.refresh();
  };
  signalRef.current = signal;
  const quick = useDemoQuick();
  useEffect(() => {
    const w = window as unknown as { xidachJoin?: () => void; xidachStart?: () => void };
    w.xidachJoin = () => {
      demo.join();
      signalRef.current();
    };
    w.xidachStart = () => {
      demo.start();
      signalRef.current();
    };
  }, [demo]);

  // Open the wanted sheet once.
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done || state === "chip" || DEALT[state]) return;
    const go = state.startsWith("waiting") ? xidach.chip?.press : xidach.button && xidach.press;
    if (!go) return;
    setDone(true);
    go();
  });
  const started = useRef(false);
  useEffect(() => {
    if (state !== "ended" || started.current || xidach.sheet.kind !== "bet") return;
    started.current = true;
    demo.start();
    signalRef.current();
  });
  // "bank-used": another member takes the whole bank while the sheet is open.
  const used = useRef(false);
  useEffect(() => {
    if (state !== "bank-used" || used.current || xidach.sheet.kind !== "bet") return;
    used.current = true;
    demo.join(20);
    signalRef.current();
  });
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current) return;
    if ((state === "refusal" || state === "lost") && xidach.sheet.kind === "open") {
      submitted.current = true;
      xidach.submitOpen({ minBet: 1, maxBet: 10, bank: 60 });
    } else if (state === "busy" && xidach.sheet.kind === "bet") {
      submitted.current = true;
      xidach.submitBet(5);
    }
  });
  return (
    <>
      {xidach.button && (
        <Button variant="pixel" data-map-xidach="" onClick={xidach.press}>
          {xidachSheetCopy.tableButton[xidach.button]}
        </Button>
      )}
      <XidachHost xidach={xidach} quick={quick} />
    </>
  );
}

export function SheetsDemo({ state }: { state: string }) {
  return (
    <main className="p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <Demo key={state} state={state} />
    </main>
  );
}
