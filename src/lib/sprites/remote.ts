import type { RoomPositionDto } from "@/lib/realtime/positions";
import { spawnTile } from "@/lib/presence/spawn";
import {
  atHome,
  atLobby,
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

/** The server's positions by member id; the own member and members not in presence are left out. */
export function positionsByMember(
  positions: readonly RoomPositionDto[],
  members: readonly { memberId: string }[],
  ownMemberId: string | null,
): Record<string, RemoteTarget> {
  const listed = new Set(members.map((m) => m.memberId));
  const out: Record<string, RemoteTarget> = {};
  for (const p of positions) {
    if (!listed.has(p.memberId) || p.memberId === ownMemberId) continue;
    out[p.memberId] = { x: p.x, y: p.y, sit: p.sit };
  }
  return out;
}

const running = (m: Motion, now: number) => m.walk !== null && now < m.walk.t0 + m.walk.duration;
// A lobby character is drawn by no static layer, so it is kept at home too (PRE-16).
const kept = (m: Motion) => m.rest.kind !== "seat" || m.walk !== null || m.seatId === null;
const same = (m: Motion, t: RemoteTarget) =>
  m.rest.kind === (t.sit ? "sit" : "stand") && m.rest.tile.x === t.x && m.rest.tile.y === t.y;

/**
 * Brings the other characters in line with the server's positions. A target that did not change keeps its motion (no
 * restart on a re-read); a new one walks from where the character is (re-routing from the tile being entered), or
 * jumps with reduced motion or when `busy` and the running remote walks already fill `MAX_WALKERS`. A target that is
 * invalid on this grid, or no target, puts the character back at its seat.
 * Everything is keyed by member id, so a motion survives a seat change. `roster`: the members drawn at a seat now.
 * `known`: the members this viewer has already seen at rest; a character first seen with a target (a reload, a return
 * to the page) is placed there with no walk, since where it came from is not known. Absent: every member counts as known.
 */
export function reconcile(
  prev: ReadonlyMap<string, Motion>,
  input: {
    targets: Readonly<Record<string, RemoteTarget>>;
    roster: ReadonlyMap<string, { seatId: string | null; who: Who }>;
    known?: ReadonlySet<string>;
  },
  c: Ctx & { busy: number },
): Map<string, Motion> {
  const out = new Map<string, Motion>();
  let walking = c.busy;
  for (const m of prev.values()) if (running(m, c.now)) walking += 1;
  for (const memberId of Object.keys(input.targets).sort()) {
    const t = input.targets[memberId];
    const entry = input.roster.get(memberId);
    if (!entry) continue;
    const { seatId, who } = entry;
    const before = prev.get(memberId);
    // A motion of the other kind (seated vs lobby, after a room move) is stale: the member starts at home.
    const base = before && (before.seatId === null) === (seatId === null) ? before : null;
    const start = base ?? homeOf(memberId, entry, c.grid);
    if (!start) continue;
    if (base && same(base, t)) {
      out.set(memberId, base);
      continue;
    }
    const mine = base !== null && running(base, c.now);
    const unseen = base === null && input.known !== undefined && !input.known.has(memberId);
    const noSlot = !mine && walking >= MAX_WALKERS;
    const r = moveTo(
      start,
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
      // A chair no walk reaches (a set against a wall) is still that chair (GAM-16).
      const chair = c.grid.sitSpots[`${t.x},${t.y}`]?.chair;
      next =
        r.outcome.reason === "unreachable" && g.ok && g.kind === (t.sit ? "sit" : "free")
          ? {
              ...atHome(start),
              rest: t.sit
                ? {
                    kind: "sit",
                    tile,
                    dir: g.dir ?? "s",
                    ...(g.pose === "stand" ? { pose: "stand" } : {}),
                    ...(chair !== undefined ? { chair } : {}),
                  }
                : { kind: "stand", tile, dir: "s" },
            }
          : null;
    }
    if (!next || !kept(next)) continue;
    if (!mine && next.walk && running(next, c.now)) walking += 1;
    out.set(memberId, next);
  }
  // A lobby member with no target stands at its spawn tile (or keeps the walk it is in).
  for (const [memberId, entry] of input.roster) {
    if (entry.seatId !== null || out.has(memberId)) continue;
    const before = prev.get(memberId);
    const lobbyMotion = before && before.seatId === null ? before : null;
    if (lobbyMotion && (lobbyMotion.rest.kind === "seat" || running(lobbyMotion, c.now))) {
      out.set(memberId, lobbyMotion);
      continue;
    }
    const home = homeOf(memberId, entry, c.grid);
    if (home) out.set(memberId, home);
  }
  // A running presence walk (a walk-out or a move to a new seat from where the character stood) belongs to no target.
  for (const [memberId, m] of prev) {
    if (!out.has(memberId) && running(m, c.now) && isPresenceWalk(m)) out.set(memberId, m);
  }
  return out;
}

const homeOf = (
  memberId: string,
  entry: { seatId: string | null; who: Who },
  grid: WalkGrid,
): Motion | null => {
  if (entry.seatId !== null) return atSeat(entry.seatId, entry.who);
  const spawn = spawnTile(grid, memberId);
  return spawn ? atLobby(entry.who, spawn) : null;
};

const isPresenceWalk = (m: Motion) =>
  m.walk !== null && (m.walk.mode === "out" || m.rest.kind === "seat");

/**
 * A presence change of a character that stands away from its seat (GAME-035): a check-out walks out from the tile it
 * stands on, a move walks to the new seat from there. The motion is keyed by the member (it keeps its key on a move). Reduced motion or no free walker slot: the end state (the character is gone, or at the new seat).
 */
export function presenceRemote(
  motions: ReadonlyMap<string, Motion>,
  intents: readonly Intent[],
  c: Ctx & { busy: number },
): Map<string, Motion> {
  const out = new Map(motions);
  for (const intent of intents) {
    if (intent.kind === "in" && intent.seat !== null) continue;
    const key = intent.who.seed;
    let walking = c.busy;
    for (const m of out.values()) if (running(m, c.now)) walking += 1;
    const next = presenceMove(out.get(key) ?? null, intent, {
      ...c,
      reduced: c.reduced || walking >= MAX_WALKERS,
    });
    out.delete(key);
    if (next && kept(next)) out.set(key, next);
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
export const remoteHiddenSeats = (motions: ReadonlyMap<string, Motion>): string[] =>
  [...motions.values()].flatMap((m) => (m.seatId === null ? [] : [m.seatId]));

export const remoteWalking = (motions: ReadonlyMap<string, Motion>): boolean =>
  [...motions.values()].some((m) => m.walk !== null);
