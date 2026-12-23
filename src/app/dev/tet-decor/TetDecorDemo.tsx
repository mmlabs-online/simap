"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { buildDrawList } from "@/lib/sprites/placement";
import { paintRoom } from "@/ui/roomlayout/paint";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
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
const VIEWS: Record<string, SeatView> = Object.fromEntries(
  LAYOUT.seats.map((s) => [
    s.id,
    { state: "occupied", avatarSeed: `sub-${s.id}`, name: s.code, look: null },
  ]),
);

export function TetDecorDemo() {
  const { atlas } = useAtlas();
  const [zoom, setZoom] = useState(2);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const list = useMemo(
    () =>
      atlas ? buildDrawList(LAYOUT, VIEWS, atlas.manifest, {}, undefined, { depth: true }) : null,
    [atlas],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlas || !list) return;
    paintRoom(canvas, atlas, list, zoom);
  }, [atlas, list, zoom]);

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
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block"
        style={{ imageRendering: "pixelated" }}
      />
    </main>
  );
}
