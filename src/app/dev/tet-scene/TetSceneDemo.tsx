"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { characterOfView } from "@/lib/character-look/resolve";
import { roomFrame } from "@/lib/layout-ai/frame";
import { WALL_TILES, wallRing } from "@/lib/layout-ai/walls";
import { characterOps, toFrameOps } from "@/lib/sprites/character";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView, Zoom } from "@/lib/sprites/layout";
import { buildDrawList, type DrawList } from "@/lib/sprites/placement";
import { SCENE_TET_KEY } from "@/lib/sprites/scene";
import type { SpriteManifest } from "@/lib/sprites/types";
import { paintRoom } from "@/ui/roomlayout/paint";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import { BenchDemo } from "./BenchDemo";
import { PictureDemo } from "./PictureDemo";
import { SeveralScenesDemo } from "./SeveralScenesDemo";
import { StandDemo } from "./StandDemo";

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});
const seat = (x: number, y: number, n: number) => ({
  ...at("desk.single", x, y),
  id: `s${n}`,
  code: `A${n}`,
});

type Person = { seed: string; x: number; y: number };
type Demo = { layout: RoomLayout; front: Person[]; behind: Person[] };

const WALLS = wallRing(
  roomFrame(14, 10, true),
  registrySpecs,
  new Set<string>(Object.values(WALL_TILES)),
).tiles.map((t) => at(t.sprite, t.x, t.y));

// A walled room: the scene stands on rows 5 and 6. A seated member and two standing people are behind it, all hidden or
// partly hidden, and three people stand on its open front row (dev drawing only: the standing spots are SIM-298).
const WALLED: Demo = {
  layout: {
    w: 14,
    h: 10,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 14, h: 10 }],
    seats: [seat(5, 3, 1), seat(2, 3, 2)],
    fixtures: [...WALLS, at(SCENE_TET_KEY, 5, 5)],
  },
  front: [
    { seed: "tet-front-a", x: 5, y: 6 },
    { seed: "tet-front-b", x: 6, y: 6 },
    { seed: "tet-front-c", x: 7, y: 6 },
  ],
  behind: [
    { seed: "tet-behind-one-row", x: 7.6, y: 4 },
    { seed: "tet-behind-two-rows", x: 6.5, y: 2.5 },
  ],
};

// An open, lobby-style room on the red Tết floor, with the mai and đào decor items beside the scene for scale.
const LOBBY: Demo = {
  layout: {
    w: 12,
    h: 7,
    floors: [{ sprite: "floor.tet.red", x: 0, y: 0, w: 12, h: 7 }],
    seats: [],
    fixtures: [at("decor.tet.mai", 1, 3), at(SCENE_TET_KEY, 4, 3), at("decor.tet.dao", 8, 3)],
  },
  front: [
    { seed: "tet-lobby-a", x: 4, y: 4 },
    { seed: "tet-lobby-b", x: 5, y: 4 },
    { seed: "tet-lobby-c", x: 6, y: 4 },
  ],
  behind: [],
};

const view = (seed: string, name: string): SeatView => ({
  state: "occupied",
  avatarSeed: seed,
  name,
  look: null,
});

const people = (list: readonly Person[], manifest: SpriteManifest) =>
  list.flatMap((p) =>
    toFrameOps(
      characterOps(
        characterOfView(view(p.seed, p.seed), p.seed),
        { anim: "stand", dir: "s", frame: 0 },
        manifest,
      ),
      p.x * 32,
      p.y * 32,
    ),
  );

/** The room's draw list with the standing people added: those behind are painted before the scene, the others last. */
function drawList(demo: Demo, manifest: SpriteManifest): DrawList {
  const views = Object.fromEntries(demo.layout.seats.map((s) => [s.id, view(`sub-${s.id}`, s.id)]));
  const list = buildDrawList(demo.layout, views, manifest);
  const scene = list.ops.findIndex((o) => o.type === "frame" && o.key === SCENE_TET_KEY);
  return {
    ...list,
    ops: [
      ...list.ops.slice(0, scene),
      ...people(demo.behind, manifest),
      ...list.ops.slice(scene),
      ...people(demo.front, manifest),
    ],
  };
}

function Room({ demo, zoom }: { demo: Demo; zoom: number }) {
  const { atlas } = useAtlas();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const list = useMemo(() => (atlas ? drawList(demo, atlas.manifest) : null), [atlas, demo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlas || !list) return;
    paintRoom(canvas, atlas, list, zoom);
  }, [atlas, list, zoom]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="block"
      style={{ imageRendering: "pixelated" }}
    />
  );
}

export function TetSceneDemo() {
  const [zoom, setZoom] = useState<Zoom>(2);

  return (
    <main className="space-y-3 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex items-center gap-3 font-mono text-sm">
        {([1, 2] as const).map((z) => (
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
      </div>
      <Room demo={WALLED} zoom={zoom} />
      <Room demo={LOBBY} zoom={zoom} />
      <StandDemo zoom={zoom} />
      <BenchDemo zoom={zoom} />
      <PictureDemo />
      <SeveralScenesDemo />
    </main>
  );
}
