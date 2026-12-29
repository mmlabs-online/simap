"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { buildDrawList } from "@/lib/sprites/placement";
import { XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import { screenRect } from "@/lib/sprites/zoom";
import {
  CARD_H,
  CARD_MAP_W,
  CARD_SHEET_SMALL_W,
  CARD_SHEET_W,
  CARD_STEP,
  CARD_W,
  paintCard,
} from "@/lib/xidach/card-art";
import { newDeck, type Card } from "@/lib/xidach/rules";
import { paintRoom } from "@/ui/roomlayout/paint";
import { useAtlas } from "@/ui/roomlayout/useAtlas";
import { PlayingCard } from "@/ui/xidach/PlayingCard";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

const TABLE = { x: 2, y: 1 };
const LAYOUT: RoomLayout = {
  w: 7,
  h: 4,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 7, h: 4 }],
  seats: [{ ...at("desk.single", 0, 2), id: "s0", code: "A1" }],
  fixtures: [at("plant.tall", 0, 0), at(XIDACH_TABLE_KEY, TABLE.x, TABLE.y)],
};
const VIEWS: Record<string, SeatView> = {
  s0: { state: "occupied", avatarSeed: "sub-s0", name: "A1", look: null },
};

/**
 * Demo-only layout in footprint px (the footprint starts 16 px below the sprite's top): the banker over the dealer
 * side, then two columns of three players. Each hand is 46 wide, each row 20 high.
 */
const HANDS: { name: string; x: number; y: number; cards: Card[] }[] = [
  { name: "Banker", x: 25, y: -16, cards: ["AS", "KH", "2D", "3C", "4S"] },
  { name: "Bình", x: 1, y: 4, cards: ["10H", "6C", "3D", "2S", "AH"] },
  { name: "Chi", x: 49, y: 4, cards: ["QS", "JD", "KC", "9H", "8D"] },
  { name: "Dũng", x: 1, y: 24, cards: ["9D", "8S", "7H", "QC", "JS"] },
  { name: "Giang", x: 49, y: 24, cards: ["7C", "5H", "4D", "10S", "KD"] },
  { name: "Hà", x: 1, y: 44, cards: ["6S", "QH", "5D", "AC", "10C"] },
  { name: "Linh", x: 49, y: 44, cards: ["3H", "4C", "5S", "6H", "2C"] },
];

const BACKS_NAME = "Face down";

type Phase = "empty" | "betting" | "reveal";

export function XidachDemo() {
  const { atlas } = useAtlas();
  const [zoom, setZoom] = useState(2);
  const [phase, setPhase] = useState<Phase>("reveal");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cardsRef = useRef<HTMLCanvasElement>(null);
  const list = useMemo(
    () =>
      atlas ? buildDrawList(LAYOUT, VIEWS, atlas.manifest, {}, undefined, { depth: true }) : null,
    [atlas],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const cards = cardsRef.current;
    if (!canvas || !cards || !atlas || !list) return;
    if (!paintRoom(canvas, atlas, list, zoom)) return;
    // The cards are vector art, so they go on their own canvas at device resolution over the pixel-art room.
    const dpr = window.devicePixelRatio || 1;
    cards.width = canvas.width * dpr;
    cards.height = canvas.height * dpr;
    cards.style.width = `${canvas.width}px`;
    cards.style.height = `${canvas.height}px`;
    const ctx = cards.getContext("2d");
    if (!ctx || phase === "empty") return;
    ctx.scale(dpr, dpr);
    for (const hand of HANDS) {
      // While betting is open there are two face-down cards per hand.
      const held = phase === "betting" ? [null, null] : hand.cards;
      held.forEach((card, i) => {
        const d = screenRect(
          {
            x: TABLE.x * 32 + hand.x + i * CARD_STEP,
            y: TABLE.y * 32 + hand.y,
            w: CARD_MAP_W,
            h: (CARD_MAP_W * CARD_H) / CARD_W,
          },
          list.bounds,
          zoom,
        );
        paintCard(ctx, card, d.left, d.top, d.width);
      });
    }
  }, [atlas, list, zoom, phase]);

  return (
    <main className="space-y-4 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
        {[1, 2, 4].map((z) => (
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
        {(["empty", "betting", "reveal"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={phase === p}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setPhase(p)}
          >
            {p}
          </button>
        ))}
      </div>
      <div className="relative w-fit" data-shot="map">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="block"
          style={{ imageRendering: "pixelated" }}
        />
        <canvas ref={cardsRef} aria-hidden="true" className="absolute top-0 left-0" />
      </div>
      <section className="max-w-sm space-y-2" data-shot="hands">
        {HANDS.map((hand) => (
          <div key={hand.name} className="space-y-1">
            <span className="block font-mono text-sm">{hand.name}</span>
            <div className="flex gap-1">
              {hand.cards.map((card) => (
                <PlayingCard
                  key={card}
                  card={card}
                  label={card}
                  // The first hand stands for your own; the rest use the small size.
                  width={hand === HANDS[0] ? CARD_SHEET_W : CARD_SHEET_SMALL_W}
                />
              ))}
            </div>
          </div>
        ))}
        <div className="space-y-1">
          <span className="block font-mono text-sm">{BACKS_NAME}</span>
          <div className="flex gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <PlayingCard key={i} card={null} width={CARD_SHEET_W} />
            ))}
          </div>
        </div>
      </section>
      <section className="flex max-w-sm flex-wrap gap-1" data-shot="faces">
        {newDeck().map((card) => (
          <PlayingCard key={card} card={card} label={card} />
        ))}
        <PlayingCard card={null} />
      </section>
    </main>
  );
}
