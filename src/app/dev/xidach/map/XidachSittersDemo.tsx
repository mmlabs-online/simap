"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { characterPainter } from "@/lib/sprites/depth";
import type { RoomLayout, Zoom } from "@/lib/sprites/layout";
import { buildDrawList, TILE } from "@/lib/sprites/placement";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY } from "@/lib/sprites/xidach";
import { canvasSize } from "@/lib/sprites/zoom";
import type { Card } from "@/lib/xidach/rules";
import { xidachScene } from "@/lib/xidach/scene";
import { cardOccluders, cardTable } from "@/lib/xidach/table-art";
import { roundViewFor } from "@/lib/xidach/view";
import { paintRoom, paintWalkers } from "@/ui/roomlayout/paint";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { XidachCards } from "@/ui/roomlayout/XidachCards";
import * as fx from "@/ui/xidach/xidach-fixtures";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";

const SET = { x: 1, y: 1 };
const FIVE: Card[] = ["AS", "KH", "2D", "3C", "4S"];
const LAYOUT: RoomLayout = {
  w: 9,
  h: 7,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 9, h: 7 }],
  seats: [],
  fixtures: [{ id: "set", sprite: XIDACH_LARGE_KEY, ...SET, rotation: 0 }],
};

/** A finished round of six five-card hands, the widest there is. */
function fullScene() {
  const base = fx.dealtFixture({ status: "finished", players: 6, banker: FIVE });
  base.hands = base.hands.map((h) => ({ ...h, cards: FIVE, cardCount: 5 }));
  const now = Date.parse(fx.FIXTURE_NOW);
  const round = roundViewFor("viewer", { ...base, endedAt: now + 600_000 }, now);
  return xidachScene({ serverNow: fx.FIXTURE_NOW, hasTable: true, enabled: true, round }, now)!;
}

/**
 * Dev-only (`?sitters=1&zoom=2`): a character seated on each of the seven chairs of the set, painted with the map's own
 * draw list, depth masks and card canvas, before anyone can sit (SIM-303). It shows the draw order.
 */
export function XidachSittersDemo({ zoom }: { zoom: Zoom }) {
  const { atlas } = useAtlas();
  const room = useRef<HTMLCanvasElement>(null);
  const people = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(fullScene, []);
  const [list, setList] = useState<ReturnType<typeof buildDrawList> | null>(null);
  const table = { x: SET.x * TILE, y: SET.y * TILE, w: 7 * TILE, h: 5 * TILE };
  const { area, line, large } = cardTable(table);

  useEffect(() => {
    if (!atlas) return;
    const next = buildDrawList(LAYOUT, {}, atlas.manifest, {}, undefined, { depth: true });
    setList(next);
    if (!room.current || !people.current) return;
    paintRoom(room.current, atlas, next, zoom);
    const occluders = [...(next.occluders ?? []), ...cardOccluders(scene, table)];
    const sitters = XIDACH_CHAIRS.map((c, i) =>
      characterPainter(
        atlas.manifest,
        `sitter-${i}`,
        { seed: `sitter-${i}`, look: null },
        {
          pose: { anim: "sit", dir: c.dir, frame: 0 },
          x: SET.x + c.x,
          y: SET.y + c.y,
          bob: 0,
          alpha: 1,
        },
        occluders,
      ),
    ).sort((a, b) => a.baseY - b.baseY);
    paintWalkers(people.current, atlas, next.bounds, zoom, sitters);
    // `table` is built from constants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atlas, zoom, scene]);

  const size = list && canvasSize(list.bounds, zoom);
  const style = size ? { width: size.w, height: size.h, imageRendering: "pixelated" as const } : {};
  return (
    <main className="p-2" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div data-demo-sitters="" className="relative w-fit">
        <canvas ref={room} className="block" style={style} />
        {atlas && list && (
          <XidachCards
            scene={scene}
            table={area}
            line={line}
            large={large}
            bounds={list.bounds}
            zoom={zoom}
            atlas={atlas}
            occluders={list.occluders ?? []}
          />
        )}
        <canvas ref={people} className="pointer-events-none absolute top-0 left-0" style={style} />
      </div>
    </main>
  );
}
