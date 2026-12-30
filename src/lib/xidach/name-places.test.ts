import { describe, expect, it } from "vitest";
import { PILL_COMPACT_W, pillWidth } from "@/lib/sprites/tag-layout";
import { screenRect, canvasSize } from "@/lib/sprites/zoom";
import { chairTags, chairTagSlots, namePlaces, XIDACH_NAMES_MIN_ZOOM } from "./name-places";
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

/** The set at a tile of a 14 x 12 room with 16 px of headroom, and alone in a room of its own size. */
const WHERE = [
  ["in the middle", set(3, 3), bounds],
  ["at the left wall", set(0, 3), bounds],
  ["at the right wall", set(7, 3), bounds],
  ["at the top wall", set(3, 0), bounds],
  ["at the bottom wall", set(3, 7), bounds],
  ["in the top left corner", set(0, 0), bounds],
  ["in the bottom right corner", set(7, 7), bounds],
  ["in a room of its own size", set(0, 0), { x: 0, y: -16, w: 224, h: 176 }],
] as const;
const zooms = Array.from({ length: 36 }, (_, i) => (i + 5) / 10);
const NAME = "Nguyễn Hoàng Phương Thảo";
const seven = (pillW?: number) =>
  Array.from({ length: 7 }, (_, chair) => ({ chair, name: NAME, pillW }));
const onScreen = (table: B, b: typeof bounds, zoom: number) =>
  cardBoxes(table).map((c) => {
    const r = screenRect(c, b, zoom);
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
const STATUS_PILLS = ["busy", "in a call", "chill", "need help"].map(pillWidth);

describe("chairTags", () => {
  it("puts the upper tags above the head, the side ones outwards and the lower ones below", () => {
    const table = set(3, 3);
    const at = chairTags(seven(), table, bounds, 2);
    const centre = (i: number) => at[i]!.box.x + at[i]!.box.w / 2;
    const x = (px: number) => (table.x + px) * 2;
    const y = (py: number) => (table.y + py + 16) * 2;
    expect(at.map((t) => t.grow)).toEqual(["up", "up", "up", "left", "right", "down", "down"]);
    expect([0, 1, 2].map(centre)).toEqual([x(112), x(48), x(176)]);
    for (const t of at.slice(0, 3)) expect(t.box.y + t.box.h).toBe(y(-8) - 2);
    expect(at[3]!.box.x + at[3]!.box.w).toBe(x(32));
    expect(at[4]!.box.x).toBe(x(192));
    for (const t of at.slice(3, 5)) expect(t.box.y + t.box.h).toBe(y(55) - 2);
    expect([5, 6].map(centre)).toEqual([x(80), x(144)]);
    for (const t of at.slice(5)) expect(t.box.y).toBe(y(160) + 2);
    for (const t of at) expect([t.box.w, t.box.h, t.pill]).toEqual([120, 16, null]);
  });

  it("is nothing below the threshold and on the old table", () => {
    expect(chairTags(seven(), set(3, 3), bounds, XIDACH_NAMES_MIN_ZOOM - 0.1)).toEqual([]);
    expect(chairTagSlots(set(3, 3), bounds, XIDACH_NAMES_MIN_ZOOM - 0.1)).toEqual([]);
    const old = { x: 96, y: 96, w: 96, h: 64 };
    expect(chairTags(seven(), old, bounds, 2)).toEqual([]);
    expect(chairTagSlots(old, bounds, 2)).toEqual([]);
  });

  it.each(WHERE)("covers no card, tag or other pill and stays in the map, %s", (_, table, b) => {
    for (const zoom of zooms) {
      const cards = onScreen(table, b, zoom);
      const canvas = canvasSize(b, zoom);
      for (const pillW of [undefined, ...STATUS_PILLS]) {
        const tags = chairTags(seven(pillW), table, b, zoom);
        expect(tags).toHaveLength(7);
        const boxes = tags.flatMap((t) => (t.pill ? [t.box, t.pill] : [t.box]));
        for (const [i, box] of boxes.entries()) {
          const what = `${zoom} ${pillW} ${JSON.stringify(box)}`;
          for (const c of cards) expect(overlap(box, c), what).toBe(false);
          for (const other of boxes.slice(i + 1)) expect(overlap(box, other), what).toBe(false);
          expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= canvas.w, what).toBe(true);
          expect(box.y + box.h <= canvas.h, what).toBe(true);
        }
      }
    }
  });

  it("keeps the slots of all seven chairs round the tags and pills of the lower ones", () => {
    for (const [, table, b] of WHERE) {
      for (const zoom of zooms) {
        const slots = chairTagSlots(table, b, zoom);
        expect(slots).toHaveLength(7);
        for (const t of chairTags(seven(pillWidth("busy")), table, b, zoom)) {
          const s = slots[t.chair]!;
          for (const box of [t.box, ...(t.pill && t.grow === "down" ? [t.pill] : [])])
            expect(box.y >= s.y && box.y + box.h <= s.y + s.h, `${zoom} ${t.chair}`).toBe(true);
        }
      }
    }
  });

  it("moves an upper tag to the place spot at the top wall, without a pill", () => {
    const table = set(3, 0);
    const at = chairTags(seven(pillWidth("busy")), table, bounds, 2);
    const spot = namePlaces(scene, table, bounds, 2)[0]!.box;
    for (const t of at.slice(0, 3)) {
      expect(t.box.y).toBe(spot.y);
      expect(t.pill).toBeNull();
    }
    expect(at[3]!.pill).not.toBeNull();
  });

  it("puts a lower tag at the map's edge at the bottom wall, without a pill", () => {
    const at = chairTags(seven(pillWidth("busy")), set(3, 7), bounds, 2);
    for (const t of at.slice(5)) {
      expect(t.box.y + t.box.h).toBe(canvasSize(bounds, 2).h);
      expect(t.pill).toBeNull();
    }
  });

  it("shows the pill in full, then as its icon, then not at all", () => {
    const busy = pillWidth("busy");
    const one = (chair: number, table: B, zoom: number) =>
      chairTags([{ chair, name: NAME, pillW: busy }], table, bounds, zoom)[0]!;
    expect(one(0, set(3, 3), 2).pill!.w).toBe(busy);
    // Against the left wall the side tag is 32 room px: no room for the label.
    expect(one(3, set(0, 3), 1).pill!.w).toBe(PILL_COMPACT_W);
    expect(one(3, set(0, 3), 0.5).pill).toBeNull();
  });

  it("puts the pill above the tag, and between the feet and the tag on the lower chairs", () => {
    const table = set(3, 3);
    const at = chairTags(seven(pillWidth("busy")), table, bounds, 4);
    for (const t of at.slice(0, 5)) expect(t.pill!.y + t.pill!.h + 2).toBe(t.box.y);
    for (const t of at.slice(5)) {
      expect(t.pill!.y).toBe((table.y + 16 + 160) * 4 + 2);
      expect(t.box.y).toBe(t.pill!.y + t.pill!.h + 2);
    }
    expect(at[3]!.pill!.x + at[3]!.pill!.w).toBe(at[3]!.box.x + at[3]!.box.w);
    expect(at[4]!.pill!.x).toBe(at[4]!.box.x);
  });

  it("keeps a pill off a box it is given", () => {
    const [tag] = chairTags([{ chair: 0, name: NAME, pillW: 60 }], set(3, 3), bounds, 2);
    const [again] = chairTags([{ chair: 0, name: NAME, pillW: 60 }], set(3, 3), bounds, 2, [
      tag!.pill!,
    ]);
    expect(again!.pill).toBeNull();
  });
});

describe("the name of a participant still away, zoomed out (SIM-304.1)", () => {
  const chairs = [0, 1, 2, 3, 4, 5, 6];

  it.each(WHERE)("meets no tag, pill or card with the other six seated, %s", (_, table, b) => {
    const met: string[] = [];
    for (let hundredths = 50; hundredths <= 100; hundredths++) {
      const zoom = hundredths / 100;
      const cards = onScreen(table, b, zoom);
      for (const away of chairs) {
        const seated = chairs.filter((c) => c !== away);
        const names = namePlaces(scene, table, b, zoom, new Set(seated));
        expect(names.map((n) => n.seat ?? 0)).toEqual([away]);
        const { box } = names[0]!;
        for (const pillW of [undefined, ...STATUS_PILLS]) {
          const tags = chairTags(
            seated.map((chair) => ({ chair, name: NAME, pillW })),
            table,
            b,
            zoom,
            [box],
          );
          const taken = [...cards, ...tags.flatMap((t) => (t.pill ? [t.box, t.pill] : [t.box]))];
          if (taken.some((o) => overlap(box, o))) met.push(`${zoom} ${away} ${pillW}`);
        }
      }
    }
    expect(met).toEqual([]);
  });

  it("goes up to the side tag below it only where the two would meet", () => {
    const at = (zoom: number) => namePlaces(scene, set(3, 3), bounds, zoom);
    expect(at(0.6).flatMap((n) => (n.raised ? [n.seat] : []))).toEqual([1, 2]);
    expect(at(1).some((n) => n.raised)).toBe(false);
  });
});

describe("namePlaces with people seated", () => {
  it("leaves out the place of a participant who rests on the chair", () => {
    expect(namePlaces(scene, set(3, 3), bounds, 1, new Set([0, 4])).map((n) => n.seat)).toEqual([
      1, 2, 3, 5, 6,
    ]);
  });
});
