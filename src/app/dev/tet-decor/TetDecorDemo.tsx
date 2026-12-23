"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { roomFrame } from "@/lib/layout-ai/frame";
import { WALL_TILES, wallRing } from "@/lib/layout-ai/walls";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { buildDrawList } from "@/lib/sprites/placement";
import { paintRoom } from "@/ui/roomlayout/paint";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";

const at = (sprite: string, x: number, y: number, rotation: 0 | 90 | 180 | 270 = 0) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation,
});

// Mai and đào at the left with a desk behind (above) and in front (below) of each; the 1 x 1 items in the middle;
// the Christmas tree at the right for scale.
const DESKS: [number, number][] = [
  [1, 1],
  [5, 1],
  [1, 6],
  [5, 6],
];
const LAYOUT: RoomLayout = {
  w: 19,
  h: 8,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 19, h: 8 }],
  seats: DESKS.map(([x, y], i) => ({ ...at("desk.single", x, y), id: `s${i}`, code: `A${i + 1}` })),
  fixtures: [
    at("decor.tet.mai", 1, 3),
    at("decor.tet.dao", 5, 3),
    at("decor.tet.quat", 8, 4),
    at("decor.tet.goat", 10, 4),
    at("decor.tet.mam", 12, 4),
    at("decor.tet.phao", 14, 4),
    at("decor.xmas.tree", 16, 3),
  ],
};
// SIM-255.1: a walled room with a lantern and a pair of câu đối on each wall (the rotation picks the view), bánh
// chưng next to the five-fruit tray, one Tết floor on each half and one occupied desk.
const WALLS = wallRing(
  roomFrame(12, 9, true),
  registrySpecs,
  new Set<string>(Object.values(WALL_TILES)),
).tiles.map((t) => at(t.sprite, t.x, t.y));
const WALLED: RoomLayout = {
  w: 12,
  h: 9,
  floors: [
    { sprite: "floor.tet.red", x: 0, y: 0, w: 6, h: 9 },
    { sprite: "floor.tet.blossom", x: 6, y: 0, w: 6, h: 9 },
  ],
  seats: [{ ...at("desk.single", 3, 4), id: "w0", code: "B1" }],
  fixtures: [
    ...WALLS,
    // North, west, east, south.
    at("decor.tet.caudoi", 2, 1),
    at("decor.tet.lantern", 4, 1),
    at("decor.tet.lantern", 7, 1),
    at("decor.tet.caudoi", 9, 1),
    at("decor.tet.lantern", 0, 3, 90),
    at("decor.tet.caudoi", 0, 5, 90),
    at("decor.tet.lantern", 11, 3, 270),
    at("decor.tet.caudoi", 11, 5, 270),
    at("decor.tet.lantern", 3, 8, 180),
    at("decor.tet.caudoi", 8, 8, 180),
    at("decor.tet.banhchung", 7, 4),
    at("decor.tet.mam", 8, 4),
  ],
};
const VIEWS: Record<string, SeatView> = Object.fromEntries(
  [...LAYOUT.seats, ...WALLED.seats].map((s) => [
    s.id,
    { state: "occupied", avatarSeed: `sub-${s.id}`, name: s.code, look: null },
  ]),
);

function Room({ layout, zoom }: { layout: RoomLayout; zoom: number }) {
  const { atlas } = useAtlas();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const list = useMemo(
    () =>
      atlas ? buildDrawList(layout, VIEWS, atlas.manifest, {}, undefined, { depth: true }) : null,
    [atlas, layout],
  );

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

export function TetDecorDemo() {
  const [zoom, setZoom] = useState(2);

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
      </div>
      <Room layout={LAYOUT} zoom={zoom} />
      <Room layout={WALLED} zoom={zoom} />
    </main>
  );
}
