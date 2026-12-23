"use client";

import { useEffect, useMemo, useRef } from "react";
import { ARENA_KEY } from "@/lib/sprites/arena";
import type { RoomLayout } from "@/lib/sprites/layout";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import type { BattleApi, BattleResult } from "@/ui/pet-battle/battle-api";
import * as fx from "@/ui/pet-battle/battle-fixtures";
import { PetBattleHost } from "@/ui/pet-battle/PetBattleHost";
import { usePetBattle } from "@/ui/pet-battle/usePetBattle";
import { useRoomBattle } from "@/ui/pet-battle/useRoomBattle";
import { RoomMap } from "@/ui/roomlayout/RoomMap";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";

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

/** A made-up server for one demo state. Every call is listed on `window.petBattleCalls`. */
function demoApi(state: string): { api: BattleApi; expire: () => void } {
  const log = (call: string) => {
    const w = window as unknown as { petBattleCalls?: string[] };
    (w.petBattleCalls ??= []).push(call);
  };
  let mine = {
    ...(state === "no-pet" ? fx.noPetStateFixture : fx.myStateFixture),
    battle: state === "waiting" || state === "ended" ? fx.waitingFixture : null,
  };
  const room = () => ({
    ...fx.roomStateFixture,
    battle: state === "accept" ? fx.spectatorOpenFixture : null,
  });
  // As on the server, every challenge is a new match.
  let opened = 0;
  let current = fx.waitingFixture;
  const set = (battle: typeof fx.waitingFixture) => {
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
  });
  // Press the way into the wanted sheet once.
  const step = useRef(0);
  const { button, sheet, press, submitOpen, refresh } = battle;
  useEffect(() => {
    if (state === "button" || state === "waiting") return;
    if (step.current === 0 && state !== "ended" && button) {
      step.current = 1;
      press();
    } else if (step.current === 1 && state === "refusal" && sheet.kind === "open") {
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

export function PetBattleDemo({ state }: { state: string }) {
  return (
    <main className="p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <ApiFetchProvider value={noApi}>
        <Demo key={state} state={state} />
      </ApiFetchProvider>
    </main>
  );
}
