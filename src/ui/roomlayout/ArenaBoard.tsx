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
import { MAX_HP, type Side } from "@/lib/pet-battle/rules";
import type { BoardRect } from "@/lib/sprites/arena-board";
import { petBattleCopy } from "../copy/pet-battle";
import { Hearts } from "../pet-battle/Hearts";
import { MoveIcon } from "../pet-battle/MoveIcon";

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

/** The two status lines of a match: what is happening now, or how it ended. */
function Status({ scene }: { scene: MatchScene }) {
  const { last, phase, result } = scene;
  if (result) {
    const who = winnerOf(scene);
    if (!who) return <p>{result.outcome === "draw" ? copy.draw : copy.void}</p>;
    return (
      <>
        <Named name={who.winner.name} rest={copy.wins(who.winner.pet.name)} />
        {result.outcome === "forfeit" && <Named name={who.loser.name} rest={copy.forfeited} />}
      </>
    );
  }
  const unhurt = last !== null && last.damage.challenger === 0 && last.damage.opponent === 0;
  const about = (line: string) => (unhurt ? `${line} · ${copy.noDamage}` : line);
  if (phase === "ready") return <p>{copy.getReady}</p>;
  if (phase === "reveal") return <p>{about(copy.round(scene.round ?? last?.no ?? 1))}</p>;
  return (
    <>
      <p>{copy.choosing(scene.round)}</p>
      {last && <p className="text-text-secondary">{about(copy.lastRound(last.no))}</p>}
    </>
  );
}

function Match({ scene }: { scene: MatchScene }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-1">
        {SIDES.map((side) => {
          const f = scene.fighters[side];
          const move = scene.last?.moves[side];
          const damage = scene.last?.damage[side] ?? 0;
          return (
            <div key={side} data-side={side} className="min-w-0 text-center">
              <p className="truncate font-semibold">{f.name}</p>
              <Hearts hp={f.hp} name={f.name} />
              <p className="flex h-5 items-center justify-center gap-1 whitespace-nowrap">
                {scene.last &&
                  (move ? (
                    <>
                      <MoveIcon move={move} size={14} />
                      {moves[move]}
                    </>
                  ) : (
                    copy.noChoice
                  ))}
                {damage > 0 && <span className="font-semibold">{copy.damage(damage)}</span>}
              </p>
            </div>
          );
        })}
      </div>
      <div className="h-8 overflow-hidden text-center">
        <Status scene={scene} />
      </div>
    </>
  );
}

/** The board above the arena (GAM-11): decoration for the eye; `ArenaStateLine` is what a screen reader reads. */
export function ArenaBoard({ scene, at }: { scene: ArenaScene; at: BoardRect }) {
  return (
    <div
      aria-hidden="true"
      data-arena-board={scene.kind}
      className="pointer-events-none absolute flex flex-col justify-center overflow-hidden rounded-md border border-divider bg-surface px-1 text-caption leading-4 text-text-primary shadow-pixel"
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
        <Match scene={scene} />
      )}
    </div>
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
