/**
 * What hides a seated character (BUG-046, PRE-09): every furniture, wall or static pet op in front of its chair row
 * covers it, except the desk, chair, devices and desk goods of any seat. Type-only imports: `depth.ts` imports `placement`, which imports this.
 */
import type { DrawOp, Rect } from "./placement";

/** A furniture, wall or static pet op: its index in emission order, its depth line and the item that drew it. */
export type StandingOp = {
  i: number;
  baseY: number;
  op: DrawOp;
  item?: { id: string; sub: boolean; x: number; y: number };
};

export type CoverSeat = {
  id: string;
  x: number;
  y: number;
  footprint: [number, number];
  chairY: number;
};

/** The seat's desk, chair and devices, and the small things standing on its desk. */
function isOwn(item: StandingOp["item"], s: CoverSeat): boolean {
  if (!item) return false;
  if (item.id === s.id || item.id.startsWith(`${s.id}:`)) return true;
  return (
    item.sub &&
    item.x >= s.x &&
    item.x < s.x + s.footprint[0] &&
    item.y >= s.y &&
    item.y < s.y + s.footprint[1]
  );
}

/**
 * The things of the seats never cover a seated character: with rows two tiles apart (the default layout) the next desk
 * would hide nearly all of the person. Everything else (`others`) covers by its depth line.
 */
export function splitStanding(standing: readonly StandingOp[], seats: readonly CoverSeat[]) {
  const seatThings: StandingOp[] = [];
  const others: StandingOp[] = [];
  for (const o of standing) {
    (seats.some((s) => isOwn(o.item, s)) ? seatThings : others).push(o);
  }
  return { seatThings, others };
}

/** The ops whose line is under the chair row (the walkers' rule, `masksFor`). */
function inFront(others: readonly StandingOp[], s: CoverSeat, tile: number): StandingOp[] {
  return others.filter((o) => o.baseY > (s.chairY + 1) * tile);
}

/** The ops that meet the box of the character's ops, grown by `grow` px on each side. */
function meeting(
  ops: readonly StandingOp[],
  character: readonly Rect[],
  grow: number,
): StandingOp[] {
  if (character.length === 0) return [];
  const left = Math.min(...character.map((o) => o.x)) - grow;
  const top = Math.min(...character.map((o) => o.y)) - grow;
  const right = Math.max(...character.map((o) => o.x + o.w)) + grow;
  const bottom = Math.max(...character.map((o) => o.y + o.h)) + grow;
  return ops.filter(
    ({ op }) => op.x < right && left < op.x + op.w && op.y < bottom && top < op.y + op.h,
  );
}

/** The ops of `others` in front of the seat that meet the character, its box grown by `grow` px. */
export function coveringOps(
  others: readonly StandingOp[],
  s: CoverSeat,
  tile: number,
  character: readonly Rect[],
  grow = 0,
): StandingOp[] {
  return meeting(inFront(others, s, tile), character, grow);
}

/** Art overhangs its tile by 1-3 px: a box that only grazes a static sitter by less than this moves nothing. */
const GRAZE = 4;

/** A character drawn by the static layer. `at` = the index of its last op when it is already placed behind its desk. */
export type StaticSitter = { seat: CoverSeat; ops: readonly DrawOp[]; at: number | null };

/** Where an op sorts inside the furniture tier: `key` is on the emission index scale, `row` breaks ties of sitters. */
export type Placed = { key: number; row: number };

/**
 * The ops that must sort in the furniture tier so that what is in front of a static sitter is painted over it. Empty
 * when nothing needs to move. `end` = the number of ops emitted before the first seat's character, screen or overlay.
 */
export function placeSitters(
  sitters: readonly StaticSitter[],
  { seatThings, others }: ReturnType<typeof splitStanding>,
  tile: number,
  end: number,
): Map<DrawOp, Placed> {
  const covered = sitters.map((s) => ({
    ...s,
    covering: coveringOps(others, s.seat, tile, s.ops, -GRAZE),
  }));
  // A sitter that is not behind its own desk is painted after all furniture: if one is covered, all of those take their
  // place by row, so a sitter in front of another stays in front.
  const reorder = covered.some((s) => s.at === null && s.covering.length > 0);
  const placed = new Map<DrawOp, Placed>();
  // Back row first: what moves for a row behind has moved before the sitters in front of it are placed.
  covered.sort((a, b) => a.seat.chairY - b.seat.chairY);
  for (const { seat, ops, at, covering } of covered) {
    let key = at;
    if (key === null) {
      if (!reorder) continue;
      // Just before the first thing in front, but never before its own things or a seat's thing it overlaps.
      const first = Math.min(end, ...inFront(others, seat, tile).map((o) => o.i));
      const under = [
        ...seatThings.filter((o) => isOwn(o.item, seat)),
        ...meeting(seatThings, ops, -GRAZE),
      ];
      key = Math.max(first, ...under.map((o) => o.i + 1)) - 0.5;
      // Never under a moved thing on this row or behind that it overlaps; on one key the sitter goes after it.
      const level = others.filter((o) => placed.has(o.op) && o.baseY <= (seat.chairY + 1) * tile);
      key = Math.max(key, ...meeting(level, ops, 0).map((o) => placed.get(o.op)!.key));
      for (const op of ops) placed.set(op, { key, row: seat.chairY });
    }
    for (const o of covering) {
      // A wall leaves its own tier; a thing emitted before the sitter (a tie on its desk's row) moves just after it.
      if (o.i > key && o.op.layer !== "wall") continue;
      const next = Math.max(o.i, key + 0.25, placed.get(o.op)?.key ?? 0);
      placed.set(o.op, { key: next, row: seat.chairY });
    }
  }
  return placed;
}

const boxesMeet = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A furniture or wall op, or a character behind its desk (under its desk's item), with its depth line and item. */
export type Ordered = { op: DrawOp; baseY: number; item?: StandingOp["item"] };

/** Both drawn by one seat: its desk, chair and devices. */
const oneSeat = (a: Ordered, b: Ordered) =>
  a.item !== undefined &&
  b.item !== undefined &&
  a.item.id.split(":")[0] === b.item.id.split(":")[0];

/** A sub-tile fixture: unlike a device, its id names no seat. */
const isProp = (o: Ordered) => o.item?.sub === true && !o.item.id.includes(":");

/**
 * Moving things for a sitter must not put one of them over an overlapping thing that stands in front of it (things on
 * one line are a tie, except a prop and two things of one seat, which keep their order). `chain` holds
 * them in the order they had before the move; each one that now sorts under an earlier one behind it is moved to just
 * after it, in `sorted` itself.
 */
export function keepOrder(sorted: DrawOp[], chain: readonly Ordered[]): void {
  for (let b = 1; b < chain.length; b++) {
    const { op, baseY } = chain[b];
    const at = sorted.indexOf(op);
    let last = at;
    for (let a = 0; a < b; a++) {
      // A prop was drawn after what it ties with, its host or a desk device: it stays on top of it.
      const tied = isProp(chain[b]) || oneSeat(chain[a], chain[b]);
      const behind = chain[a].baseY < baseY || (chain[a].baseY === baseY && tied);
      if (behind && boxesMeet(chain[a].op, op)) {
        last = Math.max(last, sorted.indexOf(chain[a].op));
      }
    }
    if (last === at) continue;
    sorted.splice(last + 1, 0, op);
    sorted.splice(at, 1);
  }
}
