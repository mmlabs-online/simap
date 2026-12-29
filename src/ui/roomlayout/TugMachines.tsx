"use client";

import { useEffect, useRef, useState } from "react";
import type { TugPlaces } from "@/lib/sprites/tug-board";
import type { TugMapScene, TugMapWin } from "@/lib/tug/map-scene";
import { tugMapCopy } from "../copy/tug";

const winKey = (w: TugMapWin) => `${w.x},${w.y},${w.memberId},${w.at}`;

/**
 * One polite line per new win. Those already there when the machines were first read are not announced, and a re-read
 * does not repeat one.
 */
export function TugAnnouncer({ wins }: { wins: readonly TugMapWin[] }) {
  const said = useRef<Set<string> | null>(null);
  const [line, setLine] = useState("");
  useEffect(() => {
    if (said.current === null) {
      said.current = new Set(wins.map(winKey));
      return;
    }
    const fresh = wins.filter((w) => !said.current!.has(winKey(w)));
    if (fresh.length === 0) {
      if (wins.length === 0) setLine("");
      return;
    }
    for (const w of fresh) said.current.add(winKey(w));
    setLine(fresh.map((w) => tugMapCopy.won(w.name, w.opponent)).join(" "));
  }, [wins]);
  return (
    <p role="status" data-map-tug-said="" className="sr-only">
      {line}
    </p>
  );
}

/**
 * The words on the machines (GAM-21): who is playing, and for a few seconds who won. The pills are decoration for the
 * eye; a screen reader reads one line per busy machine and each win once. Nothing moves or flashes.
 */
export function TugMachines({ scene, places }: { scene: TugMapScene; places: TugPlaces }) {
  return (
    <>
      {scene.busy.map((b) => (
        <p key={`${b.x},${b.y}`} data-map-tug-state="" className="sr-only">
          {tugMapCopy.playing(b.name, b.opponent)}
        </p>
      ))}
      <TugAnnouncer wins={scene.wins} />
      {places.labels.map((l) => (
        <div
          key={`${l.x},${l.y}`}
          aria-hidden="true"
          data-map-tug-name=""
          className="pointer-events-none absolute z-20 flex justify-center"
          style={{ left: l.box.x, top: l.box.y, width: l.box.w, height: l.box.h }}
        >
          <span className="max-w-full min-w-0 truncate rounded-md border border-divider bg-surface px-2 text-caption leading-4 text-text-primary shadow-pixel">
            {tugMapCopy.label(l.name)}
          </span>
        </div>
      ))}
      {places.wins.map((w) => (
        <div
          key={`${w.x},${w.y}`}
          aria-hidden="true"
          data-map-tug-win=""
          className="pointer-events-none absolute z-20 flex justify-center"
          style={{ left: w.box.x, top: w.box.y, width: w.box.w, height: w.box.h }}
        >
          <p className="flex max-w-full min-w-0 items-center rounded-md border border-divider bg-surface px-2 text-caption font-semibold whitespace-pre text-text-primary shadow-pixel">
            <span className="min-w-0 truncate">{tugMapCopy.label(w.name)}</span>
            <span className="shrink-0">{tugMapCopy.beat(w.opponent)}</span>
          </p>
        </div>
      ))}
    </>
  );
}
