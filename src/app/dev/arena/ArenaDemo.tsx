"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ARENA_FIGHTERS, ARENA_KEY } from "@/lib/sprites/arena";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { buildDrawList } from "@/lib/sprites/placement";
import { screenRect } from "@/lib/sprites/zoom";
import { frameSource } from "@/ui/roomlayout/frame-source";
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

/** Two arenas: one with the pets on the wood floor, an empty one on the carpet, among other furniture. */
const RING = { x: 4, y: 2 };
const LAYOUT: RoomLayout = {
  w: 16,
  h: 8,
  floors: [
    { sprite: "floor.wood", x: 0, y: 0, w: 11, h: 8 },
    { sprite: "floor.carpet", x: 11, y: 0, w: 5, h: 8 },
  ],
  seats: [{ ...at("desk.single", 1, 5), id: "s0", code: "A1" }],
  fixtures: [
    at("plant.tall", 0, 1),
    at("sofa", 1, 2),
    at(ARENA_KEY, RING.x, RING.y),
    at("jukebox", 8, 2),
    at("kiosk.lottery", 6, 6),
    at("counter.coffee", 9, 4),
    at("table.coffee", 4, 6),
    at("plant.large", 10, 6),
    at(ARENA_KEY, 12, 4),
  ],
};
const VIEWS: Record<string, SeatView> = {
  s0: { state: "occupied", avatarSeed: "sub-s0", name: "A1", look: null },
};

/** Static stand-ins for the two fighters; SIM-266 draws the real ones. */
const PAIRS = {
  large: ["chibi_girl", "suit_boy"],
  small: ["cat_black", "snowman"],
} as const;

export function ArenaDemo() {
  const { atlas } = useAtlas();
  const [zoom, setZoom] = useState(2);
  const [pair, setPair] = useState<keyof typeof PAIRS>("large");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const list = useMemo(
    () =>
      atlas ? buildDrawList(LAYOUT, VIEWS, atlas.manifest, {}, undefined, { depth: true }) : null,
    [atlas],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlas || !list) return;
    if (!paintRoom(canvas, atlas, list, zoom)) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    [ARENA_FIGHTERS.left, ARENA_FIGHTERS.right].forEach((box, i) => {
      const src = frameSource(atlas, `pet.${PAIRS[pair][i]}.walk.e.0`);
      if (!src) return;
      const { frame, image } = src;
      const d = screenRect(
        {
          x: RING.x * 32 + box.x + (box.w - frame.w) / 2,
          y: RING.y * 32 + box.y + box.h - frame.h,
          w: frame.w,
          h: frame.h,
        },
        list.bounds,
        zoom,
      );
      ctx.save();
      // The right pet faces left.
      if (i === 1) {
        ctx.translate(2 * d.left + d.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, d.left, d.top, d.width, d.height);
      ctx.restore();
    });
  }, [atlas, list, zoom, pair]);

  return (
    <main className="space-y-3 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex items-center gap-3 font-mono text-sm">
        {[1, 2, 3, 4].map((z) => (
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
        {(["large", "small"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={pair === p}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setPair(p)}
          >
            {p} pets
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
