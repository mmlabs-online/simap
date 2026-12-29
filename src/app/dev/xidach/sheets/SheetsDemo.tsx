"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RoundRecord } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult } from "@/ui/pet-battle/battle-api";
import * as fx from "@/ui/xidach/xidach-fixtures";
import type { XidachApi } from "@/ui/xidach/table-api";
import { useRoomXidach } from "@/ui/xidach/useRoomXidach";
import { useXidach } from "@/ui/xidach/useXidach";
import { XidachHost } from "@/ui/xidach/XidachHost";
import { Button } from "@/ui/Button";
import { xidachSheetCopy } from "@/ui/copy/xidach";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";

const fail = (code: string, status: number | null, extra = {}): BattleFailure => ({
  ok: false,
  code,
  status,
  ...extra,
});

/** Who looks in each state; Lan is the banker. */
const viewerOf = (state: string): string =>
  state === "waiting" || state === "waiting-bets" || state === "open" || state === "chip"
    ? fx.LAN.memberId
    : state === "refusal" || state === "lost"
      ? fx.LAN.memberId
      : fx.MINH.memberId;

function startRecord(state: string): RoundRecord | null {
  switch (state) {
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
 * another member bet and `window.xidachStart()` deals the round.
 */
function demoApi(state: string) {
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
  const mineRound = () =>
    record &&
    record.status !== "cancelled" &&
    (record.banker.memberId === viewer || record.hands.some((h) => h.memberId === viewer))
      ? fx.viewFixture(viewer, record)
      : null;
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
          record && record.status !== "cancelled"
            ? fx.viewFixture(viewer, record, state !== "bet-no-cap")
            : null,
      }),
    mine: async () =>
      answer({
        ...fx.myStateFixture,
        serverNow: serverNow(),
        round: mineRound(),
        ...(record?.status === "cancelled" && { last: fx.viewFixture(viewer, record) }),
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
  };
  return {
    api,
    join: (bet = 10) => add({ ...fx.BINH, bet }),
    start: () => {
      record = { ...record!, status: "players" };
    },
  };
}

function Demo({ state }: { state: string }) {
  const demo = useMemo(() => demoApi(state), [state]);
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
  const signalRef = useRef(signal);
  signalRef.current = signal;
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
    if (done || state === "chip") return;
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
      <XidachHost xidach={xidach} />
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
