"use client";

import { useEffect, useRef, useState } from "react";
import {
  announceStep,
  stillTrue,
  type Announced,
  type AnnouncerMemory,
  type ArenaScene,
  type MatchScene,
} from "@/lib/pet-battle/arena-scene";
import { MAX_HP, type PetMove, type Side } from "@/lib/pet-battle/rules";
import { ARENA_HEARTS, type BoardRect, type HeartsPlace } from "@/lib/sprites/arena-board";
import { HIT_MS } from "@/lib/sprites/arena-painters";
import { petBattleCopy } from "../copy/pet-battle";
import { Icon } from "../Icon";
import { MoveIcon } from "../pet-battle/MoveIcon";
import { useHitLanded } from "./useArenaScene";

const copy = petBattleCopy.map;
const moves = petBattleCopy.moves;
const SIDES: readonly Side[] = ["challenger", "opponent"];

/** The winner and loser of a match that has one. */
function winnerOf(scene: MatchScene) {
  const side = scene.result?.winner;
  if (!side) return null;
  return {
    winner: scene.fighters[side],
    loser: scene.fighters[side === "challenger" ? "opponent" : "challenger"],
  };
}

/** A name cut only when it is long; what follows it is never cut. */
function Named({ name, rest }: { name: string; rest: string }) {
  return (
    <span className="flex min-w-0 justify-center whitespace-pre">
      <span className="min-w-0 truncate">{name}</span>
      <span className="max-w-3/4 shrink-0 overflow-hidden text-ellipsis">{rest}</span>
    </span>
  );
}

/** The status line of a match: what is happening now, or who won. */
function Status({ scene, landed }: { scene: MatchScene; landed: boolean }) {
  const { last, phase, result } = scene;
  if (result) {
    const who = winnerOf(scene);
    if (!who) return <p>{result.outcome === "draw" ? copy.draw : copy.void}</p>;
    return <Named name={who.winner.name} rest={copy.wins(who.winner.pet.name)} />;
  }
  if (phase === "ready") return <p>{copy.getReady}</p>;
  if (phase === "choose") return <p>{copy.choosing(scene.round)}</p>;
  const unhurt = last !== null && last.damage.challenger === 0 && last.damage.opponent === 0;
  const line = copy.round(scene.round ?? last?.no ?? 1);
  return <p>{landed && unhurt ? `${line} · ${copy.noDamage}` : line}</p>;
}

function Moved({ move }: { move: PetMove | null }) {
  if (!move) return copy.noChoice;
  return (
    <>
      <MoveIcon move={move} size={14} />
      {moves[move]}
    </>
  );
}

/** The last round's moves, or who gave up. While the next is chosen they are marked as the last ones. */
function Moves({ scene, landed }: { scene: MatchScene; landed: boolean }) {
  const { last, phase, result } = scene;
  const who = winnerOf(scene);
  if (result?.outcome === "forfeit" && who) {
    return <Named name={who.loser.name} rest={copy.forfeited} />;
  }
  if (!last) return null;
  const choosing = phase === "choose";
  return (
    <div
      className={`grid w-full gap-1 ${choosing ? "grid-cols-[auto_1fr_1fr] text-text-secondary" : "grid-cols-2"}`}
    >
      {choosing && <span>{copy.last}</span>}
      {SIDES.map((side) => (
        <p
          key={side}
          data-side={side}
          className="flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Moved move={last.moves[side]} />
          {!choosing && landed && last.damage[side] > 0 && (
            <span className="font-semibold">{copy.damage(last.damage[side])}</span>
          )}
        </p>
      ))}
    </div>
  );
}

function Match({ scene, landed }: { scene: MatchScene; landed: boolean }) {
  return (
    <>
      <div className="grid h-4.5 shrink-0 grid-cols-2 items-center gap-1">
        {SIDES.map((side) => (
          <p key={side} className="min-w-0 truncate text-center font-semibold">
            {scene.fighters[side].name}
          </p>
        ))}
      </div>
      <div data-arena-moves="" className="flex h-6.5 shrink-0 items-center justify-center">
        <Moves scene={scene} landed={landed} />
      </div>
      <div data-arena-status="" className="h-4.5 shrink-0 overflow-hidden text-center">
        <Status scene={scene} landed={landed} />
      </div>
    </>
  );
}

/** The "-1" that rises from the hit on. Its delay is fixed at mount: a later change would start it again. */
function Loss({ t0, damage }: { t0: number; damage: number }) {
  const [delay] = useState(() => HIT_MS - (performance.now() - t0));
  return (
    <span
      data-arena-loss=""
      className="arena-loss rounded-full bg-surface px-1"
      style={{ animationDelay: `${delay}ms` }}
    >
      {copy.damage(damage)}
    </span>
  );
}

/** Three hearts above each fighter's pet: a lost one is an outline, so colour carries nothing. */
function FighterHearts({
  scene,
  at,
  landed,
  t0,
}: {
  scene: MatchScene;
  at: HeartsPlace;
  landed: boolean;
  /** The revealed round's instant while its number can float; null with reduced motion. */
  t0: number | null;
}) {
  return SIDES.map((side) => {
    const f = scene.fighters[side];
    const hp = landed ? f.hp : f.hpBefore;
    const damage = scene.last?.damage[side] ?? 0;
    return (
      <div
        key={side}
        aria-hidden="true"
        data-arena-hearts={side}
        // Below the arena the number rises towards the arena button, so it is drawn over it.
        className={`pointer-events-none absolute flex items-center justify-center rounded-full border border-divider bg-surface leading-none text-text-primary ${at.below ? "z-30" : "z-20"}`}
        style={{ ...at[side], width: ARENA_HEARTS.w, height: ARENA_HEARTS.h }}
      >
        {Array.from({ length: MAX_HP }, (_, i) => (
          <Icon key={i} name="favorite" filled={i < hp} size={14} />
        ))}
        {t0 !== null && damage > 0 && (
          // On the pet's side of the pill.
          <span
            className={`absolute left-1/2 -translate-x-1/2 text-caption leading-3.5 font-bold text-text-primary ${at.below ? "bottom-full" : "top-full mt-2"}`}
          >
            <Loss key={t0} t0={t0} damage={damage} />
          </span>
        )}
      </div>
    );
  });
}

/**
 * The board above the arena and the hearts above the pets (GAM-11): decoration for the eye; `ArenaStateLine` is what a
 * screen reader reads. Both change when the revealed round's hit lands.
 */
export function ArenaBoard({
  scene,
  at,
  reveal = null,
  reduced = false,
}: {
  scene: ArenaScene;
  at: BoardRect;
  reveal?: { t0: number } | null;
  reduced?: boolean;
}) {
  const landed = useHitLanded(reveal?.t0 ?? null, reduced);
  return (
    <>
      <div
        aria-hidden="true"
        data-arena-board={scene.kind}
        className={`pointer-events-none absolute flex flex-col justify-center overflow-hidden rounded-md border border-divider bg-surface px-1 text-caption leading-4 text-text-primary shadow-pixel${scene.kind === "match" ? " z-20" : ""}`}
        style={{ left: at.left, top: at.top, width: at.width, height: at.height }}
      >
        {scene.kind === "open" ? (
          <p className="flex min-w-0 justify-center whitespace-nowrap">
            <span className="min-w-0 truncate font-semibold">{scene.challenger.name}</span>
            <span className="px-px">·</span>
            <span className="max-w-14 shrink-0 truncate">{scene.challenger.pet.name}</span>
            <span className="px-px">·</span>
            <span className="shrink-0 font-semibold">{copy.stake(scene.stake)}</span>
          </p>
        ) : (
          <Match scene={scene} landed={landed} />
        )}
      </div>
      {scene.kind === "match" && at.hearts && (
        <FighterHearts
          scene={scene}
          at={at.hearts}
          landed={landed}
          t0={reduced ? null : (reveal?.t0 ?? null)}
        />
      )}
    </>
  );
}

/** The whole state of the arena in words. */
export function stateLine(scene: ArenaScene): string {
  if (scene.kind === "open") {
    const { name, pet } = scene.challenger;
    return copy.openLine(name, pet.name, scene.stake);
  }
  const { fighters, last, phase, result } = scene;
  const parts = SIDES.map((side) => {
    const f = fighters[side];
    return copy.fighter(f.name, f.pet.name, f.hp, MAX_HP);
  });
  if (phase === "ready") parts.push(copy.getReady);
  if (phase === "choose") parts.push(`${copy.choosing(scene.round)}.`);
  if (last) {
    parts.push(`${copy.round(last.no)}.`);
    for (const side of SIDES) {
      const move = last.moves[side];
      parts.push(
        copy.moved(fighters[side].name, move ? moves[move] : copy.noChoice, last.damage[side]),
      );
    }
  }
  if (result) {
    const who = winnerOf(scene);
    if (!who) parts.push(result.outcome === "draw" ? copy.draw : copy.void);
    else {
      parts.push(`${who.winner.name}${copy.wins(who.winner.pet.name)}`);
      if (result.outcome === "forfeit") parts.push(`${who.loser.name}${copy.forfeited}`);
    }
  }
  return parts.join(" ");
}

export function ArenaStateLine({ scene }: { scene: ArenaScene }) {
  return (
    <p data-arena-state="" className="sr-only">
      {stateLine(scene)}
    </p>
  );
}

/** The words of an announcement, built from the current scene; nothing once it is out of date. */
export function announcement(said: Announced | null, scene: ArenaScene | null): string {
  if (!scene || !stillTrue(said, scene)) return "";
  if (scene.kind === "open") {
    const { name, pet } = scene.challenger;
    return copy.opened(name, pet.name, scene.stake);
  }
  const { challenger: a, opponent: b } = scene.fighters;
  if (said!.event === "started") return copy.started(a.name, a.pet.name, b.name, b.pet.name);
  const who = winnerOf(scene);
  if (!who) return scene.result?.outcome === "draw" ? copy.draw : copy.void;
  const won = `${who.winner.name}${copy.wins(who.winner.pet.name)}`;
  return scene.result?.outcome === "forfeit" ? `${won} ${who.loser.name}${copy.forfeited}` : won;
}

/**
 * One polite line for a spectator: a challenge opened, a battle started and the result, once each; not the rounds, and
 * silent for the fighters, whose sheet says it. `loaded`: the arena of the shown room has been read.
 */
export function ArenaAnnouncer({ scene, loaded }: { scene: ArenaScene | null; loaded: boolean }) {
  const memory = useRef<AnnouncerMemory | null>(null);
  const [said, setSaid] = useState<Announced | null>(null);
  useEffect(() => {
    if (!loaded) {
      memory.current = null;
      setSaid(null);
      return;
    }
    const step = announceStep(memory.current, scene);
    memory.current = step.memory;
    setSaid(step.memory.said);
  }, [scene, loaded]);
  return (
    <p role="status" data-arena-announcer="" className="sr-only">
      {announcement(said, scene)}
    </p>
  );
}
