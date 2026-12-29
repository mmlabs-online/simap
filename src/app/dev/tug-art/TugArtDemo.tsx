"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RoomLayout } from "@/lib/sprites/layout";
import { buildDrawList } from "@/lib/sprites/placement";
import {
  TUG_MACHINE_KEY,
  TUG_POSES,
  TUG_POSE_SIZE,
  TUG_SHEET_URL,
  tugMachineBusyKey,
  tugPose,
  tugPoseRect,
} from "@/lib/sprites/tug";
import { TUG_MATCH_TICKS, TUG_OPPONENTS, TUG_TICK_MS, type TugOpponentId } from "@/lib/tug/rules";
import { tugCue, tugSchedule } from "@/lib/tug/schedule";
import { paintRoom } from "@/ui/roomlayout/paint";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { useReducedMotion } from "@/ui/roomlayout/useReducedMotion";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

/** The free machine and one busy machine per opponent; the first two stand side by side. Tiles. */
const MACHINES: { x: number; y: number; opponent: TugOpponentId | null }[] = [
  { x: 1, y: 1, opponent: null },
  { x: 3, y: 1, opponent: "cat" },
  { x: 6, y: 1, opponent: "buffalo" },
  { x: 1, y: 3, opponent: "monkey" },
  { x: 4, y: 3, opponent: "elephant" },
  { x: 6, y: 3, opponent: "dragon" },
];

const LAYOUT: RoomLayout = {
  w: 10,
  h: 5,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 10, h: 5 }],
  seats: [{ ...at("desk.single", 8, 1), id: "s0", code: "A1" }],
  fixtures: MACHINES.map((m) => at(TUG_MACHINE_KEY, m.x, m.y)),
};

/** Sheet pixels on screen. */
const POSE_ZOOM = 4;
const SEED = 7;

function Pose({ opponent, pose }: { opponent: TugOpponentId; pose: string }) {
  const rect = tugPoseRect(opponent, pose);
  if (!rect) return null;
  const rows = Object.values(TUG_POSES);
  const columns = Math.max(8, ...rows.map((r) => r.length));
  return (
    <div
      role="img"
      aria-label={`${opponent} ${pose}`}
      className="border border-slate-300"
      style={{
        width: rect.w * POSE_ZOOM,
        height: rect.h * POSE_ZOOM,
        boxSizing: "content-box",
        backgroundImage: `url(${TUG_SHEET_URL})`,
        backgroundPosition: `${-rect.x * POSE_ZOOM}px ${-rect.y * POSE_ZOOM}px`,
        backgroundSize: `${columns * TUG_POSE_SIZE * POSE_ZOOM}px ${rows.length * TUG_POSE_SIZE * POSE_ZOOM}px`,
        imageRendering: "pixelated",
      }}
    />
  );
}

/** One match of the fixed seed, over and over. */
function Run({ opponent }: { opponent: TugOpponentId }) {
  const [tick, setTick] = useState(0);
  const reducedMotion = useReducedMotion();
  const schedule = useMemo(() => tugSchedule(1, opponent, SEED), [opponent]);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % TUG_MATCH_TICKS), TUG_TICK_MS);
    return () => clearInterval(id);
  }, []);
  const pose = tugPose(opponent, tugCue(schedule, tick), tick, reducedMotion);
  return (
    <div className="space-y-1" data-shot="run">
      <span className="block font-mono text-sm">
        tick {tick}: {pose}
      </span>
      <Pose opponent={opponent} pose={pose} />
    </div>
  );
}

export function TugArtDemo() {
  const { atlas } = useAtlas();
  const [zoom, setZoom] = useState(2);
  const [opponent, setOpponent] = useState<TugOpponentId>("cat");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const list = useMemo(() => {
    if (!atlas) return null;
    const base = buildDrawList(LAYOUT, {}, atlas.manifest, {}, undefined, { depth: true });
    // Demo only: the busy frame replaces the machine's in the draw list; the map does this from SIM-295 on.
    const ops = base.ops.map((op) => {
      if (op.type !== "frame" || op.key !== TUG_MACHINE_KEY) return op;
      const busy = MACHINES.find((m) => m.x * 32 === op.x && m.y * 32 - 16 === op.y)?.opponent;
      return busy ? { ...op, key: tugMachineBusyKey(busy) } : op;
    });
    return { ...base, ops };
  }, [atlas]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && atlas && list) paintRoom(canvas, atlas, list, zoom);
  }, [atlas, list, zoom]);

  const button = "rounded border px-2 py-1 aria-pressed:bg-slate-200";
  return (
    <main className="space-y-4 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
        {[1, 2, 4].map((z) => (
          <button
            key={z}
            type="button"
            aria-pressed={zoom === z}
            className={button}
            onClick={() => setZoom(z)}
          >
            {z}x
          </button>
        ))}
      </div>
      <div className="w-fit" data-shot="map">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="block"
          style={{ imageRendering: "pixelated" }}
        />
      </div>
      <section className="flex w-fit max-w-full flex-col gap-2" data-shot="poses">
        <div className="flex max-w-sm flex-wrap gap-1 font-mono text-sm">
          {TUG_OPPONENTS.map(({ id }) => (
            <button
              key={id}
              type="button"
              aria-pressed={opponent === id}
              className={button}
              onClick={() => setOpponent(id)}
            >
              {id}
            </button>
          ))}
        </div>
        <Run key={opponent} opponent={opponent} />
        {TUG_POSES[opponent].map((pose) => (
          <div key={pose} className="space-y-1">
            <span className="block font-mono text-sm">{pose}</span>
            <Pose opponent={opponent} pose={pose} />
          </div>
        ))}
      </section>
    </main>
  );
}
