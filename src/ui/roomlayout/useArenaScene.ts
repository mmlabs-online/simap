"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import { arenaScene, type ArenaScene } from "@/lib/pet-battle/arena-scene";
import { attackStyle } from "@/lib/pet-battle/attack-style";
import type { RoomBattleState } from "@/lib/pet-battle/view";
import { HIT_MS, type ArenaStage } from "@/lib/sprites/arena-painters";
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

/** The instant of the revealed round on this browser's `performance.now()` scale, by battle and round. */
export type KeptT0 = { key: string; t0: number };

/**
 * `t0` is computed once per round, so a later read of it does not move the animation, and is kept after the reveal, so
 * no hit plays twice.
 */
export function keepT0(
  kept: KeptT0 | null,
  scene: ArenaScene | null,
  clock: ServerClock,
): KeptT0 | null {
  if (scene?.kind !== "match" || scene.phase !== "reveal" || !scene.last) return kept;
  const key = `${scene.battleId}:${scene.last.no}`;
  if (kept?.key === key) return kept;
  return { key, t0: clock.atPerf + (Date.parse(scene.last.resolvedAt) - clock.serverMs) };
}

/** What the overlay canvas draws of a match on the arena footprint `rect` (room px); null for an open challenge. */
export function arenaStageOf(
  scene: ArenaScene | null,
  rect: Rect,
  t0: number | null,
): ArenaStage | null {
  if (scene?.kind !== "match") return null;
  const { fighters, last, phase, result } = scene;
  const pet = (f: typeof fighters.challenger) => ({ prefix: f.pet.key, seed: f.memberId });
  return {
    rect,
    pets: { challenger: pet(fighters.challenger), opponent: pet(fighters.opponent) },
    loser: result?.winner ? (result.winner === "challenger" ? "opponent" : "challenger") : null,
    reveal:
      phase === "reveal" && last && t0 !== null
        ? { moves: last.moves, t0, style: attackStyle(scene.battleId, last.no) }
        : null,
  };
}

/** The stage of the shown scene: the same object while the scene, the arena and the round's instant stay. */
export function useArenaStage(
  scene: ArenaScene | null,
  rect: Rect | null,
  clock: ServerClock | undefined,
): ArenaStage | null {
  const kept = useRef<KeptT0 | null>(null);
  if (clock) kept.current = keepT0(kept.current, scene, clock);
  const t0 = kept.current?.t0 ?? null;
  return useMemo(() => (rect ? arenaStageOf(scene, rect, t0) : null), [scene, rect, t0]);
}

/** Whether the revealed round's hit has landed; true without a reveal and with reduced motion. One timeout. */
export function useHitLanded(t0: number | null, reduced: boolean): boolean {
  const [, setTick] = useState(0);
  const landed = t0 === null || reduced || performance.now() >= t0 + HIT_MS;
  useEffect(() => {
    if (landed) return;
    const wait = Math.max(0, t0 + HIT_MS - performance.now());
    const id = setTimeout(() => setTick((n) => n + 1), wait);
    return () => clearTimeout(id);
  });
  return landed;
}
