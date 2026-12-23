"use client";

import { useEffect, useRef, useState } from "react";
import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import { arenaScene, type ArenaScene } from "@/lib/pet-battle/arena-scene";
import type { RoomBattleState } from "@/lib/pet-battle/view";
import type { ArenaStage } from "@/lib/sprites/arena-painters";
import type { Rect } from "@/lib/sprites/placement";

/** One read of the shown room's arena with the server clock it was read on. */
export type ArenaSnapshot = { state: RoomBattleState; clock: ServerClock };

/**
 * What the arena shows of a read, on the server's clock: one timeout to the next change, so the map re-renders only
 * then, and the same object while nothing shown changes. A tab shown again is brought up to date.
 */
export function useArenaScene(snapshot: ArenaSnapshot | null): ArenaScene | null {
  const [tick, setTick] = useState(0);
  const kept = useRef<ArenaScene | null>(null);
  const next = snapshot?.state.arena
    ? arenaScene(snapshot.state.battle, serverNowMs(snapshot.clock, performance.now()))
    : null;
  if (next?.key !== kept.current?.key) kept.current = next;
  const scene = kept.current;
  const until = scene?.until ?? null;
  const clock = snapshot?.clock;
  useEffect(() => {
    if (!clock || until === null) return;
    // A little late, so a timer that fires early does not find the same moment again.
    const wait = Math.max(0, until - serverNowMs(clock, performance.now())) + 10;
    const id = setTimeout(() => setTick((n) => n + 1), wait);
    return () => clearTimeout(id);
  }, [clock, until, tick]);
  useEffect(() => {
    if (!snapshot) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [snapshot]);
  return scene;
}

/** What the overlay canvas draws of a match on the arena footprint `rect` (room px); null for an open challenge. */
export function arenaStageOf(
  scene: ArenaScene | null,
  rect: Rect,
  clock: ServerClock,
): ArenaStage | null {
  if (scene?.kind !== "match") return null;
  const { fighters, last, phase, result } = scene;
  const pet = (f: typeof fighters.challenger) => ({ prefix: f.pet.key, seed: f.memberId });
  return {
    rect,
    pets: { challenger: pet(fighters.challenger), opponent: pet(fighters.opponent) },
    loser: result?.winner ? (result.winner === "challenger" ? "opponent" : "challenger") : null,
    reveal:
      phase === "reveal" && last
        ? { moves: last.moves, t0: clock.atPerf + (Date.parse(last.resolvedAt) - clock.serverMs) }
        : null,
  };
}
