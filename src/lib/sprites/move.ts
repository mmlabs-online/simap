import { spawnTile } from "@/lib/presence/spawn";
import { walkDir } from "./avatar";
import { restPose, type Pose } from "./character";
import type { MoveIntent, MoveOutcome } from "./move-input";
import { petRestTile, petTileAt, type PetOwner, type PetRests, type PetTile } from "./pet-follow";
import type { Direction } from "./types";
import {
  FADE_MS,
  MAX_WALK_MS,
  STEP_MS,
  TRANSITION_MS,
  planWalk,
  stampPet,
  walkFrame,
  walkProgress,
  type ActiveWalk,
  type Intent,
  type WalkFrame,
  type Who,
} from "./walk";
import { findPath, pathTo, walkTarget, type Tile, type WalkGrid } from "./walk-path";

/**
 * Where the own character is, or will be when its walk ends (PRE-09). `seat` = at home: the seat spot, or the spawn
 * tile in a lobby (PRE-16).
 */
export type Rest =
  | { kind: "seat" }
  | { kind: "stand"; tile: Tile; dir: Direction }
  /** A held spot (PRE-09, PRE-17): sitting, or standing on a standing spot (`pose`). `chair`: GAM-16. */
  | { kind: "sit"; tile: Tile; dir: Direction; pose?: "stand"; chair?: number };

export type Motion = {
  /** The member the character is (`who.seed`): the key of remote motions, whatever seat or room they are in. */
  memberId: string;
  /** Null for a lobby character (PRE-16): its home is `spawn`, there is no seat. */
  seatId: string | null;
  /** The lobby spawn tile; set only when `seatId` is null. */
  spawn?: Tile;
  who: Who;
  rest: Rest;
  walk: ActiveWalk | null;
  /** The arrow key held now, and the one latched after a step that ended sitting (until release). */
  held: Direction | null;
  latched: Direction | null;
  stepAt: number;
};

export type Ctx = {
  grid: WalkGrid;
  takenSitSpots?: ReadonlySet<string>;
  now: number;
  reduced: boolean;
  transition: boolean;
  /** The rest tiles of the seats' pets (`DrawList.petRests`): walks carry the pet along (GAME-041). */
  pets?: { rests: PetRests; owners?: readonly PetOwner[] };
  /** A chained step starts its pet from here (the pet is mid-bridge of the walk it follows), not from a rest tile. */
  petFrom?: PetTile | null;
};

export const atSeat = (seatId: string, who: Who): Motion => ({
  memberId: who.seed,
  seatId,
  who,
  rest: { kind: "seat" },
  walk: null,
  held: null,
  latched: null,
  stepAt: -Infinity,
});

/** A lobby character at home: standing at its spawn tile (PRE-16). */
export const atLobby = (who: Who, spawn: Tile): Motion => ({
  memberId: who.seed,
  seatId: null,
  spawn,
  who,
  rest: { kind: "seat" },
  walk: null,
  held: null,
  latched: null,
  stepAt: -Infinity,
});

/** The tile of home: the seat spot, or the spawn tile in a lobby. */
export const homeTile = (m: Motion, g: WalkGrid): Tile | undefined =>
  m.seatId === null ? m.spawn : g.spots[m.seatId];

/** The motion back at home: `atSeat` or `atLobby` with the same who. */
export const atHome = (m: Motion): Motion => ({
  ...m,
  rest: { kind: "seat" },
  walk: null,
  held: null,
  latched: null,
  stepAt: -Infinity,
});

/** The key of a character's follow tag and painter: its seat id, or its member id in a lobby. */
export const followKey = (m: Motion): string => m.seatId ?? m.memberId;

const seatPose = (m: Motion, g: WalkGrid): Pose | null =>
  m.rest.kind === "seat"
    ? m.seatId !== null && g.spots[m.seatId]
      ? restPose(g.spots[m.seatId])
      : null
    : m.rest.kind === "sit"
      ? { anim: m.rest.pose ?? "sit", dir: m.rest.dir, frame: 0 }
      : null;

type Origin = {
  start: Tile;
  /** The tile just left when the character is between two tiles (the new walk starts there). */
  prefix: Tile | null;
  f: number;
  t0: number;
  lead: number;
  pose: Pose | null;
  /** Standing up from a sit pose at rest. */
  sitting: boolean;
};

/** The tile a new walk starts from: the tile being entered mid-walk, the walk's first tile in its lead, else the rest tile. */
function origin(m: Motion, c: Ctx): Origin | null {
  const w = m.walk;
  if (w && w.kind === "walk" && w.path.length > 1) {
    const segs = w.path.length - 1;
    const pr = walkProgress(w, c.now);
    if (pr.phase === "lead") {
      return {
        start: w.path[0],
        prefix: null,
        f: 0,
        t0: w.t0,
        lead: w.leadMs,
        pose: w.startPose,
        sitting: false,
      };
    }
    if (pr.phase === "walk") {
      const { f } = pr;
      const a = w.path[pr.i];
      const b = w.path[pr.i + 1];
      const base = { f, t0: c.now, lead: 0, pose: null, sitting: false };
      return f > 0 ? { ...base, start: b, prefix: a } : { ...base, start: a, prefix: null };
    }
  }
  const spot = homeTile(m, c.grid);
  const start = m.rest.kind === "seat" ? spot : m.rest.tile;
  if (!start) return null;
  const pose = seatPose(m, c.grid);
  const sitting = pose?.anim === "sit";
  return {
    start,
    prefix: null,
    f: 0,
    t0: c.now,
    lead: sitting && c.transition ? TRANSITION_MS : 0,
    pose,
    sitting,
  };
}

/** The tile a new walk would start from (the tile being entered mid-walk), or null. */
export const currentTile = (m: Motion, grid: WalkGrid, now: number): Tile | null =>
  origin(m, { grid, now, reduced: false, transition: false })?.start ?? null;

/**
 * A walk from `o` along `path` (starting at `o.start`); `cap` applies the 4.3 s presence cap. `dest` is the motion the
 * walk ends in: its pet rest is where the pet ends (none for a walk-out); the pet starts where it is now (GAME-041).
 */
function build(
  m: Motion,
  o: Origin,
  path: Tile[],
  v: { mode: ActiveWalk["mode"]; endPose: Pose | null; hideSeat: string | null },
  c: Ctx,
  cap: boolean,
  dest: Motion,
): ActiveWalk {
  const full = o.prefix ? [o.prefix, ...path] : path;
  const segs = full.length - 1;
  const raw = STEP_MS * segs;
  const walkMs = cap ? Math.min(MAX_WALK_MS, raw) : raw;
  const tail = v.endPose?.anim === "sit" && c.transition ? TRANSITION_MS : 0;
  const walk: ActiveWalk = {
    id: `${m.who.seed}#own`,
    seed: m.who.seed,
    kind: "walk",
    mode: v.mode,
    who: m.who,
    path: full,
    t0: o.prefix ? c.now - o.f * (walkMs / segs) : o.t0,
    duration: o.lead + walkMs + tail,
    leadMs: o.lead,
    tailMs: tail,
    startPose: o.pose,
    endPose: v.endPose,
    hideSeat: v.hideSeat,
  };
  const rests = c.pets?.rests;
  return stampPet(
    walk,
    c.petFrom !== undefined ? c.petFrom : petTileAt(m, c.now, c.grid, rests, c.pets?.owners),
    v.mode === "out" ? null : petRestTile({ ...dest, who: m.who }, c.grid, rests, c.pets?.owners),
  );
}

type Result = {
  motion: Motion;
  outcome: MoveOutcome;
  /** A walk to a real destination started (one presence write per walk, GAME-030/032); unused until then. */
  started: { tile: Tile; sit: boolean } | null;
};

const walkRunning = (m: Motion, now: number) =>
  m.walk !== null && now < m.walk.t0 + m.walk.duration;

function go(m: Motion, intent: MoveIntent, c: Ctx, chain = false): Result {
  const refuse = (reason: "unreachable" | "invalid"): Result => ({
    motion: m,
    outcome: { ok: false, reason },
    started: null,
  });
  const same = (): Result => ({ motion: m, outcome: { ok: true }, started: null });
  if (m.walk?.mode === "out") return refuse("invalid");
  if (intent.kind === "face") {
    // Only a character standing or sitting at rest turns; the seat pose is fixed and a walk keeps its direction.
    if (walkRunning(m, c.now) || m.rest.kind === "seat" || m.rest.dir === intent.dir) return same();
    return {
      motion: { ...m, rest: { ...m.rest, dir: intent.dir } },
      outcome: { ok: true },
      started: null,
    };
  }
  if (intent.kind === "step" && !chain) {
    if (m.latched === intent.dir) return same();
    if (m.held === intent.dir && (walkRunning(m, c.now) || c.now - m.stepAt < STEP_MS))
      return same();
  }
  const o = origin(m, c);
  const spot = homeTile(m, c.grid);
  if (!o || !spot) return refuse("invalid");
  const dest: Tile =
    intent.kind === "goto"
      ? intent.tile
      : intent.kind === "sit"
        ? intent.spot
        : intent.kind === "seat"
          ? spot
          : {
              x: o.start.x + (intent.dir === "e" ? 1 : intent.dir === "w" ? -1 : 0),
              y: o.start.y + (intent.dir === "s" ? 1 : intent.dir === "n" ? -1 : 0),
            };
  const r = pathTo(c.grid, [o.start], dest, {
    ownSeatId: m.seatId,
    takenSitSpots: c.takenSitSpots,
  });
  if (r.path === null) return refuse(r.reason === "unreachable" ? "unreachable" : "invalid");
  if (intent.kind === "sit" && r.target.kind !== "sit") return refuse("invalid");
  const { path, target } = r;
  const chair = c.grid.sitSpots[`${dest.x},${dest.y}`]?.chair;
  const rest: Rest =
    target.kind === "own_seat" || (m.seatId === null && intent.kind === "seat")
      ? { kind: "seat" }
      : target.kind === "sit"
        ? {
            kind: "sit",
            tile: dest,
            dir: target.dir as Direction,
            ...(target.pose === "stand" ? { pose: "stand" as const } : {}),
            ...(chair !== undefined ? { chair } : {}),
          }
        : {
            kind: "stand",
            tile: dest,
            dir: walkDir(path.length > 1 ? path[path.length - 2] : (o.prefix ?? o.start), dest),
          };
  const stepping = intent.kind === "step";
  const next: Motion = {
    ...m,
    rest,
    walk: null,
    held: stepping ? intent.dir : null,
    latched: stepping && rest.kind !== "stand" ? intent.dir : m.latched,
    stepAt: stepping ? c.now : m.stepAt,
  };
  const started = { tile: dest, sit: target.kind !== "free" };
  if (c.reduced) return { motion: next, outcome: { ok: true }, started };
  if (path.length < 2 && !o.prefix) {
    // Already there: nothing to walk; a stand-up lead in progress is cancelled.
    return m.walk && walkRunning(m, c.now)
      ? { motion: next, outcome: { ok: true }, started: null }
      : same();
  }
  const endPose: Pose | null =
    target.kind === "own_seat" && m.seatId !== null
      ? restPose(c.grid.spots[m.seatId])
      : target.kind === "sit"
        ? { anim: target.pose ?? "sit", dir: target.dir as Direction, frame: 0 }
        : null;
  return {
    motion: {
      ...next,
      walk: build(m, o, path, { mode: "move", endPose, hideSeat: null }, c, false, next),
    },
    outcome: { ok: true },
    started,
  };
}

/** A move intent of the member (PRE-09): re-routes from the tile being entered, sits on arrival, stands on the next one. */
export const moveTo = (m: Motion, intent: MoveIntent, c: Ctx): Result => go(m, intent, c);

/** The held key stops repeating; a step that ended sitting may be followed by a step again. */
export const release = (m: Motion): Motion =>
  m.held === null && m.latched === null ? m : { ...m, held: null, latched: null };

/**
 * A finished walk ends: a walk-out leaves (null), a held key chains the next step at the owner's end time (no gap, and
 * not after the pet's bridge, GAME-041); the pet carries on from where the bridge has it. Without a held key the owner
 * holds the end pose until the bridge is done.
 */
export function settle(m: Motion, c: Ctx): Motion | null {
  const w = m.walk;
  if (!w) return m;
  const end = w.t0 + w.duration;
  const chains = w.mode !== "out" && m.held !== null && m.rest.kind === "stand";
  const ownEnd = chains ? end - (w.petTailMs ?? 0) : end;
  if (c.now < ownEnd) return m;
  if (w.mode === "out") return null;
  const done: Motion = { ...m, walk: null };
  if (m.held && done.rest.kind === "stand") {
    const at = Math.max(ownEnd, c.now - STEP_MS);
    const pet = petTileAt(m, at, c.grid, c.pets?.rests, c.pets?.owners);
    const r = go(done, { kind: "step", dir: m.held }, { ...c, now: at, petFrom: pet }, true);
    if (r.outcome.ok) return r.motion;
  }
  return c.now < end ? m : done;
}

/** Esc and reduced motion: every walk ends now; the rest already holds the destination. */
export const skip = (m: Motion): Motion | null =>
  m.walk?.mode === "out" ? null : m.walk || m.held ? { ...m, walk: null, held: null } : m;

/** Whether the character is somewhere other than its seat ("Sit here" / "Back to my seat" show). */
export const isAway = (m: Motion | null): boolean =>
  m !== null && m.seatId !== null && m.rest.kind !== "seat";

/** The seat the static layer draws as away: the character is away from it or walking to or from it. */
export const ownHiddenSeat = (m: Motion | null): string | null =>
  m && m.seatId !== null && (isAway(m) || m.walk) ? m.seatId : null;

/**
 * How the static layer draws the own seat: `vacant` (empty chair, monitor on) while the character is away from it,
 * including a free walk; `away` while it walks into the seat (hideSeat) or out of the room.
 */
export const seatLook = (m: Motion | null): { seat: string; look: "away" | "vacant" } | null => {
  const seat = ownHiddenSeat(m);
  if (seat === null || m === null) return null;
  const arriving = m.walk !== null && (m.walk.hideSeat !== null || m.walk.mode === "out");
  return { seat, look: arriving ? "away" : "vacant" };
};

export type RestLabel = { kind: "seat"; seatId: string } | { kind: "chair" } | { kind: "room" };
export const restLabel = (m: Motion): RestLabel =>
  m.rest.kind === "seat" && m.seatId !== null
    ? { kind: "seat", seatId: m.seatId }
    : m.rest.kind === "sit" && m.rest.chair !== undefined
      ? { kind: "chair" }
      : { kind: "room" };

/** Where to draw the own character: the walk, a standing or sitting rest, or null at the seat (the static layer draws it). */
export function motionFrame(m: Motion, now: number): WalkFrame | null {
  if (m.walk) return walkFrame(m.walk, now);
  if (m.rest.kind === "seat") {
    return m.seatId === null && m.spawn
      ? {
          x: m.spawn.x,
          y: m.spawn.y,
          pose: { anim: "stand", dir: "s", frame: 0 },
          alpha: 1,
          bob: 0,
          done: true,
        }
      : null;
  }
  return {
    x: m.rest.tile.x,
    y: m.rest.tile.y,
    pose: {
      anim: m.rest.kind === "sit" ? (m.rest.pose ?? "sit") : "stand",
      dir: m.rest.dir,
      frame: 0,
    },
    alpha: 1,
    bob: 0,
    done: true,
  };
}

/** A layout change: a rest tile that is no longer allowed goes back to the seat; a missing own spot ends the motion. */
export function revalidate(m: Motion, grid: WalkGrid): Motion | null {
  let home = m;
  if (m.seatId === null) {
    // A lobby character: its spawn tile follows the grid; none left ends the motion.
    const spawn = spawnTile(grid, m.memberId);
    if (!spawn) return null;
    home = { ...m, spawn };
  } else if (!grid.spots[m.seatId]) return null;
  if (home.rest.kind === "seat") return home;
  const t = walkTarget(grid, home.rest.tile, { ownSeatId: home.seatId });
  const ok = t.ok && (home.rest.kind === "sit" ? t.kind === "sit" : t.kind === "free");
  if (!ok) return atHome(home);
  if (home.rest.kind !== "sit") return home;
  // Another item may now own the same tile: the way it is held follows the grid.
  const spot = grid.sitSpots[`${home.rest.tile.x},${home.rest.tile.y}`];
  // A moved xì dách set can put another chair on the tile: that one is not this sitter's (GAM-16).
  if (home.rest.chair !== undefined && spot.chair !== home.rest.chair) return atHome(home);
  if (spot.dir === home.rest.dir && spot.pose === home.rest.pose) return home;
  const { tile } = home.rest;
  return {
    ...home,
    rest: {
      kind: "sit",
      tile,
      dir: spot.dir,
      ...(spot.pose ? { pose: spot.pose } : {}),
      ...(spot.chair !== undefined ? { chair: spot.chair } : {}),
    },
  };
}

const fadeOut = (m: Motion, at: Tile, pose: Pose | null, pet: PetTile | null): ActiveWalk => ({
  id: `${m.who.seed}#own`,
  seed: m.who.seed,
  kind: "fade",
  mode: "out",
  who: m.who,
  path: [at],
  t0: 0,
  duration: FADE_MS,
  leadMs: 0,
  tailMs: 0,
  startPose: pose,
  endPose: pose ?? { anim: "stand", dir: "s", frame: 0 },
  hideSeat: null,
  ...(pet && m.who.pet ? { petFrom: pet } : {}),
});

/**
 * SIM-248.1: a lobby appearance or exit (PRE-16) carries the pet on its rest tile beside the spawn. A fade shows it
 * there with the owner's opacity; a door walk (no free entry) ends there on a walk-in and starts there on a walk-out.
 */
function lobbyPet(w: ActiveWalk | null, home: Motion, c: Ctx): ActiveWalk | null {
  if (!w || !home.who.pet) return w;
  const rest = petRestTile(home, c.grid, c.pets?.rests, c.pets?.owners);
  if (!rest) return w;
  if (w.kind === "fade") return { ...w, petFrom: rest };
  return w.mode === "in" ? stampPet(w, null, rest) : stampPet(w, rest, null);
}

/**
 * A presence change of the own seat (PRE-09 shared positions): check-in resets to the seat and walks in; move seat walks from
 * where the character is; check-out walks out from where it is (a fade without a door). Reduced motion: the end state.
 */
export function presenceMove(m: Motion | null, intent: Intent, c: Ctx): Motion | null {
  const seat = intent.kind === "move" ? intent.to : intent.seat;
  // PRE-16: a lobby member (no seat) is at home on its spawn tile.
  const spawn = seat === null ? spawnTile(c.grid, intent.who.seed) : null;
  const spot = seat === null ? spawn : c.grid.spots[seat];
  if (intent.kind === "out" && c.reduced) return null;
  if (!spot) return intent.kind === "out" ? null : m;
  const fresh = seat === null ? atLobby(intent.who, spawn!) : atSeat(seat, intent.who);
  const atRest = !m || (m.rest.kind === "seat" && !m.walk);
  const planned = () => {
    const ws = planWalk(intent, c.grid, c.now, c.transition, c.pets?.rests);
    const w = ws.length ? ws[ws.length - 1] : null;
    return { ...fresh, walk: seat === null ? lobbyPet(w, fresh, c) : w };
  };
  if (intent.kind === "in") return c.reduced ? fresh : planned();
  if (intent.kind === "move" && (c.reduced || atRest)) return c.reduced ? fresh : planned();
  if (intent.kind === "out" && atRest) return planned();
  const o = m ? origin({ ...m, walk: m.walk?.mode === "out" ? null : m.walk }, c) : null;
  if (!m || !o) return intent.kind === "out" ? null : fresh;
  const standing: Pose = {
    anim: "stand",
    dir: m.rest.kind === "stand" ? m.rest.dir : "s",
    frame: 0,
  };
  if (intent.kind === "move") {
    const chair = c.grid.spots[seat!];
    const r = pathTo(c.grid, [o.start], chair, { ownSeatId: seat });
    if (r.path === null) return fresh;
    const w = build(
      { ...m, who: intent.who },
      o,
      r.path,
      { mode: "move", endPose: restPose(chair), hideSeat: seat },
      c,
      true,
      fresh,
    );
    return { ...fresh, walk: w };
  }
  const door = c.grid.entries.length > 0 ? findPath(c.grid, c.grid.entries, o.start) : null;
  if (!door || door.length < 2) {
    return {
      ...m,
      rest: { kind: "seat" },
      walk: {
        ...fadeOut(
          m,
          o.start,
          o.pose ?? standing,
          petTileAt(m, c.now, c.grid, c.pets?.rests, c.pets?.owners),
        ),
        t0: c.now,
      },
    };
  }
  const w = build(
    m,
    o,
    [...door].reverse(),
    { mode: "out", endPose: null, hideSeat: null },
    c,
    true,
    m,
  );
  return { ...m, walk: w };
}

/**
 * Splits presence changes into the member's own (by avatar seed), those of a character that stands away from its seat
 * (a remote motion exists for the member: it walks out or moves from where it stands, GAME-035) and everyone else's.
 */
export function splitIntents(
  intents: readonly Intent[],
  ownSeed: string | null,
  remoteMembers: ReadonlySet<string>,
): { own: Intent[]; remote: Intent[]; others: Intent[] } {
  const own: Intent[] = [];
  const remote: Intent[] = [];
  const others: Intent[] = [];
  for (const i of intents) {
    const away =
      ((i.kind === "out" || i.kind === "move") && remoteMembers.has(i.who.seed)) ||
      (i.kind !== "move" && i.seat === null);
    (ownSeed !== null && i.who.seed === ownSeed ? own : away ? remote : others).push(i);
  }
  return { own, remote, others };
}
