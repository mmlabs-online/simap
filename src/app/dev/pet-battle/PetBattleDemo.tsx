"use client";

import { useEffect, useMemo, useRef } from "react";
import { ARENA_KEY } from "@/lib/sprites/arena";
import type { FighterBattle, MyBattleState } from "@/lib/pet-battle/view";
import type { RoomLayout } from "@/lib/sprites/layout";
import { toPublicSettings, type PointsHistoryItem } from "@/lib/points/history";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import type { PointsSource } from "@/lib/points/sources";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import type { BattleApi, BattleResult } from "@/ui/pet-battle/battle-api";
import * as fx from "@/ui/pet-battle/battle-fixtures";
import { PetBattleHost } from "@/ui/pet-battle/PetBattleHost";
import { usePetBattle } from "@/ui/pet-battle/usePetBattle";
import { useRoomBattle } from "@/ui/pet-battle/useRoomBattle";
import { pointsCopy } from "@/ui/copy/points";
import { buildCookieRules } from "@/ui/points/cookie-rules-rows";
import { CookieRulesView } from "@/ui/points/CookieRulesView";
import { HistoryList } from "@/ui/points/HistoryList";
import { RoomMap } from "@/ui/roomlayout/RoomMap";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import { MapDemo, type MapDemoParams } from "./MapDemo";

const LAYOUT: RoomLayout = {
  w: 9,
  h: 6,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 9, h: 6 }],
  seats: [],
  fixtures: [
    { id: "arena", sprite: ARENA_KEY, x: 3, y: 2, rotation: 0 },
    { id: "plant", sprite: "plant.tall", x: 0, y: 1, rotation: 0 },
  ],
};

/** No server here: uploaded sheets are never asked for. */
const noApi = () => Promise.reject(new Error("demo"));

const answer = <T,>(value: T): BattleResult<T> => {
  const now = performance.now();
  return { ok: true, value: { value, sentAtPerf: now, receivedAtPerf: now } };
};
const serverNow = fx.FIXTURE_NOW;

const PAST = [
  fx.pastRound(
    1,
    { challenger: "attack", opponent: "special" },
    { challenger: 0, opponent: 1 },
    -24,
  ),
  fx.pastRound(2, { challenger: null, opponent: "guard" }, { challenger: 1, opponent: 0 }, -12),
];
const hurt = {
  challenger: { ...fx.runningFixture.challenger, hp: 2 },
  opponent: { ...fx.runningFixture.opponent!, hp: 2 },
};
const third = (o: Parameters<typeof fx.fighterBattle>[0] = {}) =>
  fx.fighterBattle({ no: 3, opensIn: -2, past: PAST, ...hurt, ...o });
/** A win or a loss: Scissors into Paper in rounds 3 and 4 takes the loser's last two hearts. */
function decided(winner: "challenger" | "opponent") {
  const loser = winner === "challenger" ? "opponent" : "challenger";
  const moves = { challenger: "guard", opponent: "guard", [winner]: "special" } as const;
  const damage = { challenger: 0, opponent: 0, [loser]: 1 };
  return fx.endedBattle(
    { outcome: "win", winner },
    {
      past: [...PAST, fx.pastRound(3, moves, damage, -10), fx.pastRound(4, moves, damage, -5)],
      ...hurt,
      [loser]: { ...hurt[loser], hp: 0 },
    },
    -5,
  );
}
const even = (outcome: "draw" | "void") =>
  fx.endedBattle({ outcome, winner: null }, { past: PAST, ...hurt }, -5);

/** The states of the match sheet, each as the own read answers it. The server time stands still. */
const MATCHES: Record<string, FighterBattle> = {
  ready: fx.fighterBattle({ opensIn: 5 }),
  choose: third({ opponentReady: true }),
  chosen: third({ yourMove: "guard" }),
  reveal: third({ opensIn: 2 }),
  "give-up": third(),
  win: decided("challenger"),
  lose: decided("opponent"),
  draw: even("draw"),
  void: even("void"),
};

/** A made-up server for one demo state. Every call is listed on `window.petBattleCalls`. */
function demoApi(state: string): { api: BattleApi; expire: () => void } {
  const log = (call: string) => {
    const w = window as unknown as { petBattleCalls?: string[] };
    (w.petBattleCalls ??= []).push(call);
  };
  let mine: MyBattleState = {
    ...(state === "no-pet" ? fx.noPetStateFixture : fx.myStateFixture),
    battle: MATCHES[state] ?? (state === "waiting" || state === "ended" ? fx.waitingFixture : null),
  };
  const room = () => ({
    ...fx.roomStateFixture,
    battle: state === "accept" ? fx.spectatorOpenFixture : null,
  });
  // As on the server, every challenge is a new match.
  let opened = 0;
  let current = fx.waitingFixture;
  const set = (battle: FighterBattle) => {
    mine = { ...mine, battle: battle.status === "cancelled" ? null : battle };
    return answer({ serverNow, battle });
  };
  const api: BattleApi = {
    room: async () => answer(room()),
    mine: async () => {
      log("mine");
      return answer(mine);
    },
    one: async () => answer({ serverNow, battle: fx.expiredFixture }),
    open: async (i) => {
      log(`open ${i.stake}`);
      if (state === "refusal") return { ok: false, status: 422, code: "too_far" };
      if (state === "limited")
        return { ok: false, status: 429, code: "too_many_challenges", retryAfterS: 240 };
      opened += 1;
      current = {
        ...fx.waitingFixture,
        id: `${fx.FIXTURE_MATCH_ID}-${opened}`,
        stake: i.stake,
        pot: 2 * i.stake,
      };
      return set(current);
    },
    accept: async () => {
      log("accept");
      return set({ ...fx.runningFixture, you: "opponent" });
    },
    cancel: async () => {
      log("cancel");
      return set({ ...current, status: "cancelled", expiresAt: null });
    },
    move: async () => answer({ serverNow, battle: fx.runningFixture }),
    giveUp: async () => answer({ serverNow, battle: fx.finishedFixture }),
  };
  // "ended": the challenge leaves the own read, as after its 2 minutes.
  return { api, expire: () => (mine = { ...mine, battle: null }) };
}

function Demo({ state }: { state: string }) {
  const { api, expire } = useMemo(() => demoApi(state), [state]);
  const roomBattle = useRoomBattle(api, fx.FIXTURE_ROOM_ID, { active: true, live: true });
  const battle = usePetBattle(api, {
    roomId: fx.FIXTURE_ROOM_ID,
    superAdmin: false,
    live: true,
    room: roomBattle.state,
    near: true,
    refreshRoom: roomBattle.refresh,
    roomReadNo: null,
    // Always near: the walk to the arena (D245) never runs here.
    here: true,
    seatId: null,
    ownTile: null,
    layoutKey: null,
    arena: true,
    walk: () => null,
    send: () => {},
  });
  // Press the way into the wanted sheet once.
  const step = useRef(0);
  const { button, sheet, press, submitOpen, refresh, askGiveUp } = battle;
  // A read every few ticks keeps the clock at the fixture's time.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (!MATCHES[state]) return;
    const id = setInterval(() => refreshRef.current(), 100);
    return () => clearInterval(id);
  }, [state]);
  useEffect(() => {
    if (state === "give-up" && step.current === 0 && sheet.kind === "match") {
      step.current = 1;
      askGiveUp();
    }
    if (state === "button" || state === "waiting" || MATCHES[state]) return;
    if (step.current === 0 && state !== "ended" && button) {
      step.current = 1;
      press();
    } else if (
      step.current === 1 &&
      (state === "refusal" || state === "limited") &&
      sheet.kind === "open"
    ) {
      step.current = 2;
      submitOpen(1);
    } else if (step.current === 0 && state === "ended" && sheet.kind === "waiting") {
      step.current = 1;
      expire();
      refresh();
    }
  });
  return (
    <>
      <RoomMap
        layout={LAYOUT}
        seatViews={{}}
        items={[]}
        zoom={1}
        presenceView={{
          roomId: fx.FIXTURE_ROOM_ID,
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          arena: { button: battle.button, onPress: battle.press },
        }}
      />
      <PetBattleHost battle={battle} />
    </>
  );
}

const past = (
  id: string,
  source: PointsSource,
  amount: number,
  opponent: string | null,
): PointsHistoryItem => ({
  id,
  source,
  amount,
  reason: null,
  date: "2026-12-23",
  createdAt: "2026-12-23T03:00:00Z",
  actor: null,
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  ...(opponent ? { battle: { opponent: { id: "demo", displayName: opponent } } } : {}),
});

/** My Portal -> Cookies, the history rows of the battle sources next to the event ones. */
function HistoryDemo() {
  return (
    <div className="max-w-xl">
      <HistoryList
        items={[
          past("1", "battle_payout", 20, "Lan"),
          past("2", "battle_stake", -10, "Lan"),
          past("3", "battle_refund", 10, "Đặng Thị Phương Thảo"),
          past("4", "battle_stake", -10, "Đặng Thị Phương Thảo"),
          past("5", "event_return", 120, null),
          past("6", "event_hold", -120, null),
        ]}
        status="ready"
        errorCode={null}
        hasMore={false}
        loadingMore={false}
        onLoadMore={() => {}}
        onRetry={() => {}}
        emptyText={pointsCopy.history.empty}
        liveText=""
        variant="member"
      />
    </div>
  );
}

function RulesDemo() {
  const rules = buildCookieRules(
    { ...toPublicSettings(POINTS_DEFAULTS), enabled: true },
    { count: 2, more: false },
    [{ price: 5, hidden: false }],
    null,
    { maxStake: 20, dailyStakeCap: 50 },
  );
  return (
    <CookieRulesView gate="on" status="ready" rules={rules} errorCode={null} onRetry={() => {}} />
  );
}

export function PetBattleDemo({ state, map }: { state: string; map: MapDemoParams }) {
  return (
    <main className="p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <ApiFetchProvider value={noApi}>
        {state === "history" ? (
          <HistoryDemo />
        ) : state === "rules" ? (
          <RulesDemo />
        ) : state.startsWith("map-") || state === "arena-removed" ? (
          <MapDemo key={state} state={state} {...map} />
        ) : (
          <Demo key={state} state={state} />
        )}
      </ApiFetchProvider>
    </main>
  );
}
