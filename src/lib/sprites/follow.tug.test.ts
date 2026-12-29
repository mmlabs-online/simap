import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TugMapScene } from "@/lib/tug/map-scene";
import {
  applyFollow,
  followPoints,
  FOLLOW_GAP,
  type FollowAvoid,
  type FollowEl,
  type FollowEls,
  type FollowPoint,
} from "./follow";
import { TILE, type Rect } from "./placement";
import { PILL_H, TAG_H } from "./tag-layout";
import { tugKeepOut, tugPlaces } from "./tug-board";
import type { SpriteManifest } from "./types";
import type { WalkFrame } from "./walk";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const TAG_W = 60;
const PILL_W = 74;
const el = (): FollowEl => ({ style: { transform: "", visibility: "" } });
const els = (status: boolean) => {
  const e: FollowEls = {
    tag: el(),
    bubble: el(),
    bubbleW: 80,
    bubbleH: 30,
    tagW: TAG_W,
    ...(status ? { pill: el(), pillW: PILL_W } : {}),
  };
  return e;
};
const yOf = (e: FollowEl) => Number(/, (-?[\d.]+)px, 0\)$/.exec(e.style.transform)![1]);
const meets = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const AREA = { w: 600, h: 600 };

/** Where the tag, with its pill, ends up. */
function block(e: FollowEls, p: FollowPoint): Rect {
  const h = TAG_H + (e.pill ? FOLLOW_GAP + PILL_H : 0);
  const w = e.pill ? PILL_W : TAG_W;
  return { x: Math.max(0, Math.min(p.x - w / 2, AREA.w - w)), y: yOf(e.tag) - h, w, h };
}
const place = (p: FollowPoint, e: FollowEls, avoid?: FollowAvoid) =>
  applyFollow(new Map([["a", e]]), [p], AREA, avoid);

const machine = (row: number) => ({ x: 3, y: row, w: 2, h: 1 });
const scene: TugMapScene = {
  busy: [{ x: 3, y: 0, memberId: "a", name: "Lan", opponent: "cat" }],
  wins: [],
  nextAt: null,
  key: "",
};

/** A character at a tile beside the machine in `row`, and what the map keeps off. */
function setUp(row: number, zoom: number, at: { x: number; y: number }, bob = 0) {
  const machines = [machine(row)];
  const busy = { ...scene, busy: [{ ...scene.busy[0]!, y: row }] };
  const bounds = { x: 0, y: 0, w: 10 * TILE, h: 10 * TILE };
  const { labels } = tugPlaces({
    machines,
    scene: busy,
    bounds,
    zoom,
    labelText: (e) => e.name,
    winText: (e) => e.name,
  });
  const frame: WalkFrame = {
    ...at,
    pose: { anim: "stand", dir: "n", frame: 0 },
    alpha: 1,
    bob,
    done: true,
  };
  const [point] = followPoints(
    [{ seatId: "a", who: { seed: "a", look: null }, frame }],
    manifest,
    bounds,
    zoom,
    true,
  );
  const screen = {
    x: (3 * TILE + 9) * zoom,
    y: (row * TILE - 6) * zoom,
    w: 24 * zoom,
    h: 19 * zoom,
  };
  const pill = labels[0]?.box;
  return {
    point: point!,
    screen,
    pill,
    avoid: { boxes: [], screens: tugKeepOut(machines, labels, busy, bounds, zoom) },
  };
}

describe("applyFollow and busy tug-of-war machines", () => {
  for (const row of [1, 2, 3]) {
    for (const zoom of [0.5, 0.6, 0.7, 0.8, 1, 1.2, 2]) {
      it.each([false, true])(`row ${row} at zoom ${zoom}, status pill %s`, (status) => {
        for (const at of [
          { x: 3, y: row + 1 },
          { x: 4, y: row + 1 },
          { x: 5, y: row },
          { x: 2, y: row },
        ]) {
          const s = setUp(row, zoom, at);
          const e = els(status);
          place(s.point, e, s.avoid);
          expect(meets(block(e, s.point), s.screen)).toBe(false);
          if (s.pill) expect(meets(s.pill, s.screen)).toBe(false);
        }
      });
    }
  }

  it("goes below the feet when there is no room above, leaving the bubble above the head", () => {
    const s = setUp(1, 1, { x: 3, y: 2 });
    const e = els(false);
    place(s.point, e, s.avoid);
    expect(yOf(e.tag)).toBe(s.point.feet! + FOLLOW_GAP + TAG_H);
    expect(yOf(e.bubble!)).toBe(s.point.y - FOLLOW_GAP);
  });

  it("is lifted above the pill when there is room", () => {
    const s = setUp(3, 1, { x: 3, y: 4 });
    const e = els(false);
    place(s.point, e, s.avoid);
    expect(yOf(e.tag)).toBe(s.pill!.y - FOLLOW_GAP);
  });

  it("does not move with the step bob", () => {
    for (const row of [1, 3]) {
      for (const zoom of [0.5, 0.8, 1, 1.2]) {
        for (let x = 1; x <= 6; x += 0.125) {
          const [a, b] = [0, 1].map((bob) => {
            const s = setUp(row, zoom, { x, y: row + 1 }, bob);
            const e = els(false);
            place(s.point, e, s.avoid);
            return { y: yOf(e.tag), atHead: yOf(e.tag) === s.point.y - FOLLOW_GAP };
          });
          // Following the head it bobs with it; moved off the screen it stays at one height.
          expect(b!.atHead).toBe(a!.atHead);
          if (!a!.atHead) expect(b!.y).toBe(a!.y);
        }
      }
    }
  });

  it("places every tag as before away from a busy machine", () => {
    const table = [{ x: 200, y: 200, w: 104, h: 44 }];
    const cards = [{ x: 200, y: 250, w: 96, h: 60 }];
    const far = [{ x: 500, y: 500, w: 24, h: 19 }];
    for (const status of [false, true]) {
      for (let x = 0; x < 400; x += 20) {
        for (let y = 0; y < 400; y += 7) {
          const point = { seatId: "a", x, y, still: y, feet: y + 32 };
          const out = [
            { boxes: table, over: cards },
            { boxes: table, over: cards, screens: [] },
            { boxes: table, over: cards, screens: far },
          ].map((avoid) => {
            const e = els(status);
            place(point, e, avoid);
            return [e.tag, e.bubble!, e.pill].map((i) => i?.style.transform);
          });
          expect(out[1]).toEqual(out[0]);
          expect(out[2]).toEqual(out[0]);
        }
      }
    }
  });
});
