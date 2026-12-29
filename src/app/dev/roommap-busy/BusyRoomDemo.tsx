"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { hiddenPetsOf } from "@/lib/pet-battle/arena-scene";
import { arenaBoardRect } from "@/lib/sprites/arena-board";
import { tugBoxes, tugPlaces, tugScreenKey, tugScreensOf } from "@/lib/sprites/tug-board";
import { tugMapCopy } from "@/ui/copy/tug";
import { TugMachines } from "@/ui/roomlayout/TugMachines";
import { buildDrawList, TILE } from "@/lib/sprites/placement";
import { cardOccluders } from "@/lib/xidach/table-art";
import { XidachCards } from "@/ui/roomlayout/XidachCards";
import { registrySpecs } from "@/lib/sprites/item-spec";
import { atSeat, type Motion } from "@/lib/sprites/move";
import { findPath, walkGrid, type Tile } from "@/lib/sprites/walk-path";
import { PET_IDS } from "@/lib/sprites/wardrobe";
import { offSeatRests, offSeatSleepers, restingPets } from "@/lib/sprites/pet-follow";
import { STEP_MS, type ActiveWalk } from "@/lib/sprites/walk";
import { ArenaBoard } from "@/ui/roomlayout/ArenaBoard";
import { paintRoom } from "@/ui/roomlayout/paint";
import { useArenaScene, useArenaStage } from "@/ui/roomlayout/useArenaScene";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { WalkLayer } from "@/ui/roomlayout/WalkLayer";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import {
  BAR_MS,
  BUSY_TABLE,
  busyBattle,
  busyTug,
  busyXidach,
  busyLayout,
  busyViews,
  frameStats,
  pruneWindow,
  type Stats,
} from "./busy-fixture";

const WALKERS = 8;
const STEPS = 10;

/** Dev-only busy room (GAME-029, VIS-05): 8 looping walkers, one standing own character, idle and ambient on every seat. */
export function BusyRoomDemo({
  battle = false,
  xidach = false,
  tug = false,
}: {
  battle?: boolean;
  xidach?: boolean;
  tug?: boolean;
}) {
  const { atlas } = useAtlas();
  const [zoom, setZoom] = useState(1);
  const layout = useMemo(() => busyLayout(battle, xidach, tug), [battle, xidach, tug]);
  const tugScene = useMemo(() => (tug ? busyTug(Date.now()) : null), [tug]);
  const grid = useMemo(() => walkGrid(layout, registrySpecs), [layout]);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const list = useMemo(() => {
    if (!atlas) return null;
    const { views, presence, devices } = busyViews(layout);
    return buildDrawList(layout, views, atlas.manifest, devices, undefined, {
      presence,
      idle: true,
      ambient: true,
      pets: true,
      depth: true,
      arena: battle ? true : undefined,
      tugScreens: tugScreensOf(tugScreenKey(tugScene)),
    });
  }, [atlas, layout, battle, tugScene]);

  const spots = useMemo(() => {
    const out: Tile[] = [];
    for (let i = 0; i < grid.free.length; i++) {
      if (grid.free[i]) out.push({ x: i % grid.w, y: Math.floor(i / grid.w) });
    }
    return out;
  }, [grid]);

  const plan = useMemo(() => {
    const pick = () => spots[Math.floor(Math.random() * spots.length)];
    return (from: (Tile | null)[]): ActiveWalk[] =>
      from.map((start, n) => {
        let path: Tile[] | null = null;
        for (let tries = 0; tries < 50 && !path; tries++) {
          const a = start ?? pick();
          const found = findPath(grid, [a], pick());
          if (found && found.length >= 6 && found.length <= 16) path = found;
        }
        const stay = start ?? pick();
        const who = { seed: `walker-${n}`, look: null, pet: `pet.${PET_IDS[n % PET_IDS.length]}` };
        return {
          id: who.seed,
          seed: who.seed,
          kind: "walk",
          mode: "move",
          who,
          // No route found: stay put on a two-node walk (a one-node path has no direction and throws in `walkDir`).
          path: path ?? [stay, stay],
          t0: performance.now(),
          // The same length for all, so the eight stay in motion together.
          duration: STEP_MS * STEPS,
          leadMs: 0,
          tailMs: 0,
          startPose: null,
          endPose: null,
          hideSeat: null,
        };
      });
  }, [grid, spots]);

  const [walks, setWalks] = useState<ActiveWalk[]>([]);
  useEffect(() => {
    if (spots.length > 0) setWalks(plan(Array.from({ length: WALKERS }, () => null)));
  }, [spots, plan]);

  const own = useMemo<Motion | null>(() => {
    const tile = spots[Math.floor(spots.length / 2)];
    if (!tile) return null;
    const m = atSeat("own", { seed: "own", look: null, pet: `pet.${PET_IDS[0]}` });
    return { ...m, rest: { kind: "stand", tile, dir: "s" } };
  }, [spots]);

  // Three sofa sitters with pets (GAME-041.1): the off-seat allocator and the sleeping pets are part of the measurement.
  const sitters = useMemo<Motion[]>(
    () =>
      Object.values(grid.sitSpots)
        .slice(0, 3)
        .map((spot, n) => ({
          ...atSeat(`sofa-${n}`, {
            seed: `sofa-${n}`,
            look: null,
            pet: `pet.${PET_IDS[(n + 1) % PET_IDS.length]}`,
          }),
          rest: { kind: "sit", tile: { x: spot.x, y: spot.y }, dir: spot.dir },
        })),
    [grid],
  );
  const offSeat = useMemo(
    () => offSeatRests(own ? [own, ...sitters] : sitters, grid, list?.petRests),
    [own, sitters, grid, list],
  );
  const pets = useMemo(
    () => restingPets(list?.pets, offSeatSleepers(sitters, offSeat)),
    [list, sitters, offSeat],
  );

  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!battle) return;
    const id = setInterval(() => setStep((n) => n + 1), 2000);
    return () => clearInterval(id);
  }, [battle]);
  const snapshot = useMemo(() => {
    if (!battle) return null;
    const serverMs = Date.now();
    return {
      state: {
        serverNow: new Date(serverMs).toISOString(),
        arena: true,
        enabled: true,
        battle: busyBattle(step, serverMs),
      },
      clock: { serverMs, atPerf: performance.now() },
    };
  }, [battle, step]);
  const scene = useArenaScene(snapshot);
  const arena = list?.arena ?? null;
  const stage = useArenaStage(scene, arena, snapshot?.clock);
  const hiddenPets = useMemo(
    () =>
      hiddenPetsOf(scene, {
        arena: arena !== null,
        roomId: "busy",
        failed: false,
      }),
    [scene, arena],
  );
  const board =
    scene && arena && list
      ? arenaBoardRect(arena, list.bounds, zoom, { kind: scene.kind, button: false })
      : null;

  const cards = useMemo(() => (xidach ? busyXidach() : null), [xidach]);
  const table = useMemo(
    () => ({ x: BUSY_TABLE.x * TILE, y: BUSY_TABLE.y * TILE, w: 3 * TILE, h: 2 * TILE }),
    [],
  );
  const occluders = useMemo(
    () => [...(list?.occluders ?? []), ...(cards ? cardOccluders(cards, table) : [])],
    [list, cards, table],
  );

  const tugShown = useMemo(
    () =>
      tugScene && list
        ? tugPlaces({
            machines: tugBoxes(layout.fixtures, registrySpecs),
            scene: tugScene,
            bounds: list.bounds,
            zoom,
            labelText: (e) => tugMapCopy.label(e.name),
            winText: (w) => tugMapCopy.won(w.name, w.opponent),
          })
        : null,
    [tugScene, list, layout, zoom],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlas || !list) return;
    paintRoom(canvas, atlas, list, zoom);
  }, [atlas, list, zoom]);

  const [readout, setReadout] = useState<Stats | null>(null);
  useEffect(() => {
    const seen: { t: number; d: number }[] = [];
    let last = 0;
    let id = 0;
    const loop = (t: number) => {
      if (last > 0) seen.push({ t, d: t - last });
      last = t;
      pruneWindow(seen, t);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    const tick = setInterval(() => setReadout(frameStats(seen.map((s) => s.d))), 1000);
    // Restarting the window (zoom change) starts a fresh measurement.
    return () => {
      cancelAnimationFrame(id);
      clearInterval(tick);
    };
  }, [zoom]);

  return (
    <main className="space-y-3 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex items-center gap-3 font-mono text-sm">
        {[1, 2].map((z) => (
          <button
            key={z}
            type="button"
            aria-pressed={zoom === z}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setZoom(z)}
          >
            {z}x
          </button>
        ))}
        <output data-testid="frame-readout">
          {readout
            ? `frames ${readout.frames}, p50 ${readout.p50.toFixed(1)} ms, p95 ${readout.p95.toFixed(1)} ms, over ${BAR_MS} ms ${(readout.over * 100).toFixed(1)}%`
            : "measuring"}
        </output>
      </div>
      {atlas && list && (
        <div className="relative inline-block">
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="block"
            style={{ imageRendering: "pixelated" }}
          />
          {cards && (
            <XidachCards
              scene={cards}
              table={table}
              line={table.y + table.h}
              bounds={list.bounds}
              zoom={zoom}
              atlas={atlas}
              occluders={list.occluders ?? []}
            />
          )}
          <WalkLayer
            atlas={atlas}
            walks={walks}
            own={own}
            onOwnSettle={() => {}}
            onOwnFrame={() => {}}
            remote={sitters}
            onRemoteSettle={() => {}}
            idle={list.idle ?? []}
            pets={pets}
            offSeat={offSeat}
            petGrid={grid}
            ambient={list.ambient ?? []}
            occluders={occluders}
            top={list.top ?? []}
            bounds={list.bounds}
            zoom={zoom}
            onDone={() => {
              // An empty commit first (the delay lets React flush it), so the layer's frame loop, keyed on "walking", restarts.
              const ends = walks.map((x) => x.path[x.path.length - 1] ?? null);
              setWalks([]);
              setTimeout(() => {
                setWalks(plan(ends));
              }, 50);
            }}
            onIdleFail={() => {}}
            onAmbientFail={() => {}}
            arena={stage}
            hiddenPets={hiddenPets}
          />
          {tugScene && tugShown && <TugMachines scene={tugScene} places={tugShown} />}
          {scene && board && <ArenaBoard scene={scene} at={board} reveal={stage?.reveal} />}
        </div>
      )}
    </main>
  );
}
