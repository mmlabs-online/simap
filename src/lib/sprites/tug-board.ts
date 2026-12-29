/**
 * The tug-of-war machines on the room map (GAM-21): their footprints, the opponents on their screens, the way a player
 * faces and where the name labels and win bubbles go. Pure code.
 */
import { dirToward } from "./move-input";
import { isNearKiosk } from "@/lib/lottery/near";
import type { TugMapEntry, TugMapScene, TugMapWin } from "@/lib/tug/map-scene";
import type { TugOpponentId } from "@/lib/tug/rules";
import { footprintAtSpec, type ItemSpecLookup } from "./item-spec";
import type { Placement, Zoom } from "./layout";
import type { Motion } from "./move";
import { petRestOf } from "./pet-follow";
import { TILE, type Rect } from "./placement";
import { PILL_H, TAG_H } from "./tag-layout";
import { TUG_MACHINE_KEY } from "./tug";
import type { Box } from "./xidach-board";
import { canvasSize, screenRect } from "./zoom";

/** The machine art has 16 px of headroom above its 2 x 1 footprint (style guide §8). */
export const TUG_HEADROOM = 16;
/** The opponent's picture on the machine art, in art px from its top left (art top = footprint top - headroom). */
export const TUG_SCREEN = { x: 9, y: 10, w: 24, h: 19 } as const;
/** Art rows above the screen's frame: what a pill may cover of its own machine. */
export const TUG_SCREEN_TOP = TUG_SCREEN.y;
export const TUG_LABEL = { h: PILL_H, max: 160, min: 40 } as const;
export const TUG_WIN = { h: TAG_H, max: 180 } as const;
export const TUG_BUTTON = { w: 64, h: 44 } as const;
export type TugButtonPlace = Box & { under?: true };
/** A generous estimate: the pill itself is only as wide as its words, so short names are never cut. */
const LETTER = 8;
const PAD = 20;
const GAP = 2;

/** A placed machine's footprint, in tiles. */
export type TugBox = { x: number; y: number; w: number; h: number };

export function tugBoxes(fixtures: readonly Placement[], specs: ItemSpecLookup): TugBox[] {
  return fixtures.flatMap((f) => {
    if (f.sprite !== TUG_MACHINE_KEY) return [];
    const fp = footprintAtSpec(f.sprite, f.rotation, specs);
    return fp ? [{ x: f.x, y: f.y, w: fp[0], h: fp[1] }] : [];
  });
}

const tileKey = (t: { x: number; y: number }) => `${t.x},${t.y}`;

/** The busy screens as one string ("x,y,opponent|…"), so the draw list is rebuilt only when a screen changes. */
export const tugScreenKey = (scene: TugMapScene | null): string =>
  (scene?.busy ?? []).map((b) => `${b.x},${b.y},${b.opponent}`).join("|");

/** The `tugScreens` option of `buildDrawList`; undefined with every screen free. */
export function tugScreensOf(key: string): ReadonlyMap<string, TugOpponentId> | undefined {
  if (key === "") return undefined;
  return new Map(
    key.split("|").map((part) => {
      const [x, y, opponent] = part.split(",");
      return [`${x},${y}`, opponent as TugOpponentId];
    }),
  );
}

/**
 * A player standing near their machine is drawn facing it. Only what is drawn: a new object for the painter, never for
 * the store. A walking or sitting character (a held standing spot is a sit rest) is returned unchanged.
 */
export function tugFacing(
  m: Motion,
  scene: TugMapScene | null,
  machines: readonly TugBox[],
): Motion {
  if (!scene || m.walk !== null) return m;
  const play = scene.busy.find((b) => b.memberId === m.who.seed);
  const box = play && machines.find((b) => tileKey(b) === tileKey(play));
  if (!box) return m;
  const rest = petRestOf(m);
  if (rest.kind !== "stand") return m;
  const { tile } = rest;
  if (!isNearKiosk(tile, box)) return m;
  const dir = dirToward(tile, {
    x: Math.min(Math.max(tile.x, box.x), box.x + box.w - 1),
    y: Math.min(Math.max(tile.y, box.y), box.y + box.h - 1),
  });
  // A lobby character at home is drawn facing south.
  if (dir === rest.dir) return m;
  return { ...m, rest: { kind: "stand", tile, dir } };
}

export type TugLabel = TugMapEntry & { box: Box };
export type TugWinBubble = TugMapWin & { box: Box };
export type TugPlaces = { labels: TugLabel[]; wins: TugWinBubble[] };

const textWidth = (text: string): number => [...text.normalize("NFC")].length * LETTER + PAD;

const meets = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Moves `box` up until it is off every box of `taken`, or at the map's top. */
function liftAbove(box: Box, taken: readonly Box[]): Box {
  for (
    let hit = taken.find((t) => meets(box, t));
    hit && box.y > 0;
    hit = taken.find((t) => meets(box, t))
  ) {
    box.y = Math.max(0, hit.y - GAP - box.h);
  }
  return box;
}

/** A machine's art (footprint and headroom) on the screen. */
const artRect = (m: TugBox, bounds: Rect, zoom: Zoom) =>
  screenRect(
    { x: m.x * TILE, y: m.y * TILE - TUG_HEADROOM, w: m.w * TILE, h: m.h * TILE + TUG_HEADROOM },
    bounds,
    zoom,
  );

/** A machine in the row above, whose screen anything above this one would cover. */
const stacked = (m: TugBox, machines: readonly TugBox[]): boolean =>
  machines.some((o) => o.y === m.y - 1 && Math.abs(o.x - m.x) < m.w);

const covered = (box: Box, boxes: readonly Box[]): number =>
  boxes.reduce(
    (sum, o) =>
      sum +
      Math.max(0, Math.min(box.x + box.w, o.x + o.w) - Math.max(box.x, o.x)) *
        Math.max(0, Math.min(box.y + box.h, o.y + o.h) - Math.max(box.y, o.y)),
    0,
  );

/**
 * Where **Play** floats: above the machine's art, or on the machine's own cabinet when another one stands in the row
 * above. Where that covers a box of `avoid` (other buttons and what comes before them) or of `soft` (press areas that
 * give way only to those), the first free place of these: lifted over what is in the way, then row by row (the usual
 * one, on the cabinet, under the art, under a box), in each the machine's column before beside a box. A place must stay
 * at its own machine: touching its column, at most one button above its usual place or half a button below its place
 * under the art, and nearer to it than to any other machine. With none free, the one that covers least of `avoid`, then
 * of `soft`. It is always inside the map. `under`: it is below the art, so it points up.
 */
export function tugButtonAt(i: {
  machine: { x: number; y: number };
  machines: readonly TugBox[];
  bounds: Rect;
  zoom: Zoom;
  avoid?: readonly Box[];
  soft?: readonly Box[];
}): TugButtonPlace | null {
  const m = i.machines.find((b) => tileKey(b) === tileKey(i.machine));
  if (!m) return null;
  const s = artRect(m, i.bounds, i.zoom);
  const canvas = canvasSize(i.bounds, i.zoom);
  const { w, h } = TUG_BUTTON;
  const avoid = i.avoid ?? [];
  const soft = i.soft ?? [];
  const at = (x: number, y: number): Box => ({
    x: Math.round(Math.max(0, Math.min(x, canvas.w - w))),
    y: Math.round(Math.max(0, Math.min(y, canvas.h - h))),
    w,
    h,
  });
  const x = s.left + s.width / 2 - w / 2;
  const above = s.top - GAP - h;
  const under = s.top + s.height + GAP;
  const usual = at(x, stacked(m, i.machines) ? s.top : above);
  const free = (b: Box) => covered(b, avoid) === 0 && covered(b, soft) === 0;
  const placed = (b: Box): TugButtonPlace => (b.y >= s.top + s.height ? { ...b, under: true } : b);
  if (free(usual)) return placed(usual);

  const boxes = [...avoid, ...soft];
  const columns = [x, ...boxes.flatMap((o) => [o.x - GAP - w, o.x + o.w + GAP])];
  const below = boxes.map((o) => o.y + o.h + GAP);
  const onArt = (y: number) => y < s.top + s.height;
  // Under a box while still on the machine's own art counts as on the cabinet.
  const rows = [s.top, ...below.filter(onArt), under, ...below.filter((y) => !onArt(y))];
  const others = i.machines.filter((o) => o !== m).map((o) => artRect(o, i.bounds, i.zoom));
  const from = (b: Box, a: typeof s) =>
    Math.hypot(b.x + b.w / 2 - a.left - a.width / 2, b.y + b.h / 2 - a.top - a.height / 2);
  const own = (b: Box) =>
    b.x <= s.left + s.width &&
    b.x + b.w >= s.left &&
    b.y >= s.top - 2 * (h + GAP) &&
    b.y <= under + h / 2 &&
    others.every((o) => from(b, s) <= from(b, o));
  const places = [
    usual,
    liftAbove({ ...usual }, avoid),
    ...[usual.y, ...rows].flatMap((y) => columns.map((cx) => at(cx, y))),
  ].filter((b, n) => n === 0 || own(b));
  let best = usual;
  let cost = [covered(usual, avoid), covered(usual, soft)] as const;
  for (const b of places) {
    if (free(b)) return placed(b);
    const next = [covered(b, avoid), covered(b, soft)] as const;
    if (next[0] < cost[0] || (next[0] === cost[0] && next[1] < cost[1])) [best, cost] = [b, next];
  }
  return placed(best);
}

/**
 * Name labels sit above their machine art, at most as wide as the gap to the next machine (and to the map's edge), so
 * they never overlap each other; with under `TUG_LABEL.min` px of room there is none. A machine with another in the
 * row above would cover that screen, so its label sits on its own cabinet's head instead, or is left off when zoomed
 * out too far to clear its own screen. A label at the height of the **Play** `button` is narrowed to stay off it, or
 * left off. Win bubbles move up past each other and `avoid`. `winText` is the whole sentence, for the bubble's width.
 */
export function tugPlaces(i: {
  machines: readonly TugBox[];
  scene: TugMapScene;
  bounds: Rect;
  zoom: Zoom;
  labelText: (e: TugMapEntry) => string;
  winText: (w: TugMapWin) => string;
  avoid?: readonly Box[];
  button?: Box | null;
}): TugPlaces {
  const canvas = canvasSize(i.bounds, i.zoom);
  const headFits = TUG_SCREEN_TOP * i.zoom >= TUG_LABEL.h;
  const at = new Map(
    i.machines.map((m) => {
      const s = artRect(m, i.bounds, i.zoom);
      const under = stacked(m, i.machines);
      const above = s.top - GAP - TUG_LABEL.h;
      // On the top row the pill is held at the map's edge, and left off when that would reach the screen.
      const atEdge = s.top + TUG_SCREEN_TOP * i.zoom >= TUG_LABEL.h ? 0 : null;
      const label = under ? (headFits ? Math.max(0, s.top) : null) : above >= 0 ? above : atEdge;
      return [tileKey(m), { cx: s.left + s.width / 2, top: s.top, label }];
    }),
  );
  const labels = i.scene.busy.flatMap((e) => {
    const m = at.get(tileKey(e));
    if (!m || m.label === null) return [];
    const top = m.label;
    let room = Math.min(TUG_LABEL.max, 2 * m.cx, 2 * (canvas.w - m.cx));
    for (const [key, o] of at) {
      // Only a machine whose label would be at the same height can be run into.
      if (key !== tileKey(e) && o.label !== null && Math.abs(o.label - top) < TUG_LABEL.h) {
        room = Math.min(room, Math.abs(o.cx - m.cx) - GAP);
      }
    }
    const b = i.button;
    if (b && top < b.y + b.h && b.y < top + TUG_LABEL.h) {
      // The label is centred on its machine, so it may reach as far as the button on both sides.
      room = Math.min(room, 2 * (Math.max(b.x - m.cx, m.cx - (b.x + b.w)) - GAP));
    }
    if (room < TUG_LABEL.min) return [];
    const w = Math.floor(Math.min(room, textWidth(i.labelText(e))));
    return [{ ...e, box: { x: Math.round(m.cx - w / 2), y: top, w, h: TUG_LABEL.h } }];
  });
  const taken: Box[] = [...(i.avoid ?? [])];
  const wins = i.scene.wins.flatMap((e) => {
    const m = at.get(tileKey(e));
    if (!m) return [];
    const w = Math.min(TUG_WIN.max, canvas.w, textWidth(i.winText(e)));
    const box = liftAbove(
      {
        x: Math.round(Math.max(0, Math.min(m.cx - w / 2, canvas.w - w))),
        y: Math.max(0, m.top - GAP - TUG_WIN.h),
        w,
        h: TUG_WIN.h,
      },
      taken,
    );
    taken.push(box);
    return [{ ...e, box }];
  });
  return { labels, wins };
}

/**
 * What name tags keep off: per busy machine its screen and, in the same box, its name pill, so that a tag passing a
 * row of machines is moved to one height and not to two.
 */
export function tugKeepOut(
  machines: readonly TugBox[],
  labels: readonly TugLabel[],
  scene: TugMapScene,
  bounds: Rect,
  zoom: Zoom,
): Box[] {
  return scene.busy.flatMap((e) => {
    const m = machines.find((b) => tileKey(b) === tileKey(e));
    if (!m) return [];
    const s = screenRect(
      {
        x: m.x * TILE + TUG_SCREEN.x,
        y: m.y * TILE - TUG_HEADROOM + TUG_SCREEN.y,
        w: TUG_SCREEN.w,
        h: TUG_SCREEN.h,
      },
      bounds,
      zoom,
    );
    const screen = { x: s.left, y: s.top, w: s.width, h: s.height };
    const pill = labels.find((l) => tileKey(l) === tileKey(e))?.box;
    if (!pill) return [screen];
    const x = Math.min(screen.x, pill.x);
    const y = Math.min(screen.y, pill.y);
    return [
      {
        x,
        y,
        w: Math.max(screen.x + screen.w, pill.x + pill.w) - x,
        h: screen.y + screen.h - y,
      },
    ];
  });
}
