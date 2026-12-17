import type { RoomPositionDto } from "@/lib/realtime/positions";
import type { RoomPresenceMember } from "@/lib/presence/types";
import {
  atSeat,
  moveTo,
  presenceMove,
  revalidate,
  settle,
  skip,
  type Ctx,
  type Motion,
} from "./move";
import { MAX_WALKERS, type Intent, type Who } from "./walk";
import { walkTarget, type Tile, type WalkGrid } from "./walk-path";

/** Where another member's character is (PRE-09 shared positions): a tile, standing or sitting. */
export type RemoteTarget = { x: number; y: number; sit: boolean };

/** The server's positions by the seat their member is checked in to; the own seat and members not in presence are left out. */
export function positionsBySeat(
  positions: readonly RoomPositionDto[],
  members: readonly RoomPresenceMember[],
  ownSeatId: string | null,
): Record<string, RemoteTarget> {
  const seatOf = new Map(members.map((m) => [m.memberId, m.seatId]));
  const out: Record<string, RemoteTarget> = {};
  for (const p of positions) {
    const seat = seatOf.get(p.memberId);
    if (seat === undefined || seat === ownSeatId) continue;
    out[seat] = { x: p.x, y: p.y, sit: p.sit };
  }
  return out;
}

const running = (m: Motion, now: number) => m.walk !== null && now < m.walk.t0 + m.walk.duration;
const kept = (m: Motion) => m.rest.kind !== "seat" || m.walk !== null;
const same = (m: Motion, t: RemoteTarget) =>
  m.rest.kind === (t.sit ? "sit" : "stand") && m.rest.tile.x === t.x && m.rest.tile.y === t.y;

/**
 * Brings the other characters in line with the server's positions. A target that did not change keeps its motion (no
 * restart on a re-read); a new one walks from where the character is (re-routing from the tile being entered), or
 * jumps with reduced motion or when `busy` and the running remote walks already fill `MAX_WALKERS`. A target that is
 * invalid on this grid, or no target, puts the character back at its seat.
 * `known`: the seats this viewer has already seen at rest; a character first seen with a target (a reload, a return to
 * the page) is placed there with no walk, since where it came from is not known. Absent: every seat counts as known.
 */
export function reconcile(
  prev: ReadonlyMap<string, Motion>,
  input: {
    targets: Readonly<Record<string, RemoteTarget>>;
    present: ReadonlySet<string>;
    who: (seatId: string) => Who | null;
    known?: ReadonlySet<string>;
  },
  c: Ctx & { busy: number },
): Map<string, Motion> {
  const out = new Map<string, Motion>();
  let walking = c.busy;
  for (const m of prev.values()) if (running(m, c.now)) walking += 1;
  for (const seatId of Object.keys(input.targets).sort()) {
    const t = input.targets[seatId];
    const who = input.present.has(seatId) ? input.who(seatId) : null;
    if (!who) continue;
    const old = prev.get(seatId);
    const base = old && old.who.seed === who.seed ? old : null;
    if (base && same(base, t)) {
      out.set(seatId, base);
      continue;
    }
    const mine = base !== null && running(base, c.now);
    const unseen = base === null && input.known !== undefined && !input.known.has(seatId);
    const noSlot = !mine && walking >= MAX_WALKERS;
    const r = moveTo(
      base ?? atSeat(seatId, who),
      t.sit
        ? { kind: "sit", spot: { x: t.x, y: t.y } }
        : { kind: "goto", tile: { x: t.x, y: t.y } },
      {
        grid: c.grid,
        now: c.now,
        reduced: c.reduced || noSlot || unseen,
        transition: c.transition,
        pets: c.pets,
      },
    );
    let next: Motion | null = r.motion;
    if (!r.outcome.ok) {
      const tile: Tile = { x: t.x, y: t.y };
      const g = walkTarget(c.grid, tile, { ownSeatId: seatId });
      next =
        r.outcome.reason === "unreachable" && g.ok && g.kind === (t.sit ? "sit" : "free")
          ? {
              ...atSeat(seatId, who),
              rest: { kind: t.sit ? "sit" : "stand", tile, dir: g.dir ?? "s" },
            }
          : null;
    }
    if (!next || !kept(next)) continue;
    if (!mine && next.walk && running(next, c.now)) walking += 1;
    out.set(seatId, next);
  }
  // A running presence walk (a walk-out or a move to a new seat from where the character stood) belongs to no target.
  for (const [seatId, m] of prev) {
    if (!out.has(seatId) && running(m, c.now) && isPresenceWalk(m)) out.set(seatId, m);
  }
  return out;
}

const isPresenceWalk = (m: Motion) =>
  m.walk !== null && (m.walk.mode === "out" || m.rest.kind === "seat");

/**
 * A presence change of a character that stands away from its seat (GAME-035): a check-out walks out from the tile it
 * stands on, a move walks to the new seat from there. The motion is keyed by the seat it ends at (the new seat on a
 * move). Reduced motion or no free walker slot: the end state (the character is gone, or at the new seat).
 */
export function presenceRemote(
  motions: ReadonlyMap<string, Motion>,
  intents: readonly Intent[],
  c: Ctx & { busy: number },
): Map<string, Motion> {
  const out = new Map(motions);
  for (const intent of intents) {
    if (intent.kind === "in") continue;
    const from = intent.kind === "move" ? intent.from : intent.seat;
    const to = intent.kind === "move" ? intent.to : intent.seat;
    let walking = c.busy;
    for (const m of out.values()) if (running(m, c.now)) walking += 1;
    const next = presenceMove(out.get(from) ?? null, intent, {
      ...c,
      reduced: c.reduced || walking >= MAX_WALKERS,
    });
    out.delete(from);
    if (next && kept(next)) out.set(to, next);
  }
  return out;
}

/** A finished walk ends: the character stays at its rest tile. */
export function settleRemote(
  motions: ReadonlyMap<string, Motion>,
  c: Ctx,
): ReadonlyMap<string, Motion> {
  const out = new Map<string, Motion>();
  for (const [id, m] of motions) {
    const next = settle(m, c);
    if (next && kept(next)) out.set(id, next);
  }
  return out;
}

/** Esc and reduced motion: every remote walk ends now. */
export function skipRemote(motions: ReadonlyMap<string, Motion>): ReadonlyMap<string, Motion> {
  const out = new Map<string, Motion>();
  for (const [id, m] of motions) {
    const next = skip(m);
    if (next && kept(next)) out.set(id, next);
  }
  return out;
}

/** A layout change: a rest tile that is no longer allowed goes back to the seat. */
export function revalidateRemote(
  motions: ReadonlyMap<string, Motion>,
  grid: WalkGrid,
): ReadonlyMap<string, Motion> {
  const out = new Map<string, Motion>();
  for (const [id, m] of motions) {
    const next = revalidate(m, grid);
    if (next && kept(next)) out.set(id, next);
  }
  return out;
}

/** The seats the static layer draws as away: every character away from its seat or walking. */
export const remoteHiddenSeats = (motions: ReadonlyMap<string, Motion>): string[] => [
  ...motions.keys(),
];

export const remoteWalking = (motions: ReadonlyMap<string, Motion>): boolean =>
  [...motions.values()].some((m) => m.walk !== null);
