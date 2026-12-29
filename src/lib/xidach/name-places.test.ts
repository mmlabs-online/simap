import { describe, expect, it } from "vitest";
import { screenRect, canvasSize } from "@/lib/sprites/zoom";
import { namePlaces, XIDACH_NAMES_MIN_ZOOM } from "./name-places";
import type { XidachScene } from "./scene";
import { cardBoxes } from "./table-art";

const person = { name: "Nguyễn Hoàng Phương Thảo", cardCount: 5 };
const scene: XidachScene = {
  key: "k",
  roomId: "r",
  roundId: "r1",
  phase: "players",
  you: "spectator",
  until: null,
  banker: person,
  players: Array.from({ length: 6 }, (_, i) => ({ seat: i + 1, ...person })),
};
const bounds = { x: 0, y: -16, w: 448, h: 400 };
type B = { x: number; y: number; w: number; h: number };
const overlap = (a: B, b: B) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const set = (x: number, y: number) => ({ x: x * 32, y: y * 32, w: 224, h: 160 });

describe("namePlaces", () => {
  it.each([
    [3, 3],
    [0, 0],
    [7, 7],
  ])("covers no card and no other name, inside the map (set at %s, %s)", (x, y) => {
    const table = set(x, y);
    for (let tenths = 5; tenths <= 40; tenths++) {
      const zoom = tenths / 10;
      const names = namePlaces(scene, table, bounds, zoom);
      expect(names).toHaveLength(7);
      const cards = cardBoxes(table).map((c) => {
        const r = screenRect(c, bounds, zoom);
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      });
      const canvas = canvasSize(bounds, zoom);
      for (const [i, { box }] of names.entries()) {
        for (const c of cards) expect(overlap(box, c), `${zoom} ${i}`).toBe(false);
        for (const other of names.slice(i + 1))
          expect(overlap(box, other.box), `${zoom} ${i}`).toBe(false);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(canvas.w);
        expect(box.y + box.h).toBeLessThanOrEqual(canvas.h);
      }
    }
  });

  it("is narrower for a side name at the map's edge", () => {
    const left = namePlaces(scene, set(0, 3), bounds, 2).find((n) => n.seat === 3)!;
    const free = namePlaces(scene, set(3, 3), bounds, 2).find((n) => n.seat === 3)!;
    expect(free.box.w).toBe(120);
    expect(left.box).toMatchObject({ x: 0, w: 64 });
    const right = namePlaces(scene, set(7, 3), bounds, 2).find((n) => n.seat === 4)!;
    expect(right.box.x + right.box.w).toBe(canvasSize(bounds, 2).w);
    expect(right.box.w).toBeLessThan(120);
  });

  it("is at the participant's seat, and empty below the threshold and on the old table", () => {
    const one = { ...scene, players: [scene.players[3]!] };
    expect(namePlaces(one, set(3, 3), bounds, 1).map((n) => [n.seat, n.grow])).toEqual([
      [null, "up"],
      [4, "right"],
    ]);
    expect(namePlaces(scene, set(3, 3), bounds, XIDACH_NAMES_MIN_ZOOM - 0.1)).toEqual([]);
    expect(namePlaces(scene, { x: 96, y: 96, w: 96, h: 64 }, bounds, 2)).toEqual([]);
  });
});
