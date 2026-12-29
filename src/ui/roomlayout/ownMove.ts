"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { lobbyHome } from "@/lib/presence/home";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import type { SeatView } from "@/lib/sprites/layout";
import type { MoveIntent, MoveOutcome } from "@/lib/sprites/move-input";
import {
  atHome,
  atLobby,
  atSeat,
  isAway,
  moveTo,
  presenceMove,
  release,
  restLabel,
  revalidate,
  settle,
  skip,
  type Motion,
  type Rest,
} from "@/lib/sprites/move";
import type { PetOwner, PetRests } from "@/lib/sprites/pet-follow";
import type { ActiveWalk, Intent, Who } from "@/lib/sprites/walk";
import { walkTarget, type Tile, type WalkGrid } from "@/lib/sprites/walk-path";
import { movementCopy } from "../copy/movement";

export type OwnSnap = {
  motion: Motion | null;
  /** The member's avatar seed, remembered after check-out so the walk-out is still the controller's. */
  ownSeed: string | null;
  /** What the map's live region says after a move ends (PRE-09). */
  said: string | null;
  /** Counts announcements, so the same text can be announced again. */
  saidN: number;
};

const restsOf = (
  s: Pick<OwnSync, "petRests" | "getPetRests" | "getPetOwners"> | null | undefined,
) => {
  const rests = s?.getPetRests?.() ?? s?.petRests;
  const owners = s?.getPetOwners?.();
  return rests || owners ? { pets: { rests: rests ?? {}, owners } } : {};
};

export type OwnSync = {
  roomId: string;
  ownSeatId: string | null;
  views: Readonly<Record<string, SeatView>>;
  presence: Readonly<Record<string, SeatPresence>> | undefined;
  grid: WalkGrid | null;
  takenSitSpots?: ReadonlySet<string>;
  /** Tile key "x,y" of the member's own xì dách chair while they are in its round (GAM-16). */
  ownChair?: string | null;
  reduced: boolean;
  transition: boolean;
  codes: Readonly<Record<string, string>>;
  /** The own member id, given while a lobby is shown (PRE-16): the seed of the own character without a seat. */
  ownMemberId?: string | null;
  /** The own look when the member is seatless in the shown lobby; null otherwise (no seat, no lobby character). */
  lobbyWho?: Who | null;
  /** The pets' rest tiles (`DrawList.petRests`): own walks carry the pet along (GAME-041). */
  petRests?: PetRests;
  /** The rest tiles of the render being committed (a ref read when a walk is planned); wins over `petRests`. */
  getPetRests?: () => PetRests | undefined;
  /** The owners with a pet that rest off their seat, as of the render being committed: the off-seat allocator's input (GAME-041.1). */
  getPetOwners?: () => readonly PetOwner[] | undefined;
};

type PresenceCtx = { grid: WalkGrid; reduced: boolean; transition: boolean };

export const whoOf = (v: SeatView | undefined): Who | null =>
  v?.avatarSeed
    ? {
        seed: v.avatarSeed,
        look: v.look,
        ...(v.character ? { character: v.character } : {}),
        ...(v.pet ? { pet: v.pet } : {}),
      }
    : null;

/** The motion is the own character's home here: the own seat, or the own lobby character (no seat). */
const ownsHome = (s: OwnSync | null, m: Motion) =>
  s !== null && (s.ownSeatId ? m.seatId === s.ownSeatId : !!s.lobbyWho && m.seatId === null);

const tileKey = (t: Tile) => `${t.x},${t.y}`;

/**
 * The spots the member's own moves cannot reach: the ones others hold, plus every xì dách chair that is neither their
 * own nor the one they are on (GAM-16). Their own chair is a target although an earlier sitter is still drawn there.
 * Another tab's move is applied with the held spots alone.
 */
function blockedSpots(s: OwnSync, m: Motion | null, own: string | null) {
  const chairs = Object.entries(s.grid!.sitSpots).filter(([, spot]) => spot.chair !== undefined);
  if (chairs.length === 0) return s.takenSitSpots;
  const on = m?.rest.kind === "sit" ? tileKey(m.rest.tile) : null;
  const taken = new Set(s.takenSitSpots);
  for (const [key] of chairs) {
    if (key === own || key === on) taken.delete(key);
    else taken.add(key);
  }
  return taken;
}

const destKey = (m: Motion | null) =>
  !m || m.rest.kind === "seat" ? "seat" : `${m.rest.kind}:${m.rest.tile.x},${m.rest.tile.y}`;

/**
 * The own character's movement (PRE-09): one store per map. Presence walks of the member's own seat, intents from the
 * map and the controls outside it all land here; it never calls the API: a walk the member starts is reported once through `onDestination`.
 * No timers: the clock is read per call, and the walk layer calls `settle` when a frame is done.
 */
export function createOwnMove(o: {
  now: () => number;
  onAway: (away: boolean) => void;
  /** One call per walk start of the member (GAME-032): the new destination; never for presence walks. */
  onDestination?: (w: PositionWrite) => void;
  /** A move of the member that changes nothing ("be where I already am"): PRE-17, it replaces a waiting ask. */
  onStay?: (w: PositionWrite) => void;
  /** The character has reached a xì dách chair (GAM-16). True: someone else announces it, not the map. */
  onChairArrival?: () => boolean;
}) {
  let s: OwnSync | null = null;
  let roomId: string | null = null;
  let motion: Motion | null = null;
  let ownSeed: string | null = null;
  let said: string | null = null;
  let pending = false;
  let away = false;
  let saidN = 0;
  // Only a move of the member (not a presence walk) is announced when it ends.
  let announce = false;
  // An entry another tab wrote while a walk of this tab runs: applied when the walk has settled (GAME-035).
  // Also the first adoption of a reloaded tab that arrived before the grid or motion existed (BUG-022).
  let queuedRemote: PositionWrite | null = null;
  // The queued entry is placed at once with no walk (the server position after a reload, BUG-022).
  let queuedInstant = false;
  let snap: OwnSnap = { motion, ownSeed, said, saidN };
  const subs = new Set<() => void>();

  const emit = () => {
    snap = { motion, ownSeed, said, saidN };
    subs.forEach((f) => f());
  };
  const set = (next: Motion | null) => {
    if (next === motion) return;
    motion = next;
    emit();
    if (isAway(next) !== away) {
      away = isAway(next);
      o.onAway(away);
    }
  };
  // The destination the server holds for the own character: the rest of the motion (null and a seat rest: cleared).
  const destOf = ({ rest: a }: Motion): PositionWrite =>
    a.kind === "seat"
      ? { kind: "reset" }
      : { kind: "move", x: a.tile.x, y: a.tile.y, sit: a.kind === "sit" };
  const write = (before: Motion | null, after: Motion) => {
    if (destKey(before) !== destKey(after)) o.onDestination?.(destOf(after));
  };
  const say = (m: Motion) => {
    const l = restLabel(m);
    if (l.kind === "chair" && o.onChairArrival?.()) {
      said = null;
      emit();
      return;
    }
    saidN += 1;
    said =
      l.kind === "seat"
        ? movementCopy.youAreAtSeat(s?.codes[l.seatId] ?? "")
        : l.kind === "chair"
          ? movementCopy.youAreAtTable
          : movementCopy.youAreInRoom;
    emit();
  };
  // Another tab's destination (OQ-126): shown here, never written back (no ping-pong), never announced.
  const applyRemote = (w: PositionWrite, instant = false) => {
    const c = ctx();
    if (!motion || !c || !ownsHome(s, motion)) return;
    if (w.kind === "reset") {
      if (destKey(motion) === "seat" && !motion.walk) return;
      said = null;
      announce = false;
      set(atHome(motion));
      return;
    }
    if (destKey(motion) === `${w.sit ? "sit" : "stand"}:${w.x},${w.y}`) return;
    const r = moveTo(
      motion,
      w.sit
        ? { kind: "sit", spot: { x: w.x, y: w.y } }
        : { kind: "goto", tile: { x: w.x, y: w.y } },
      // Not the own-move list: the server holds this place, also a chair of an earlier round.
      { ...c, takenSitSpots: s?.takenSitSpots },
    );
    if (!r.outcome.ok || r.motion === motion) return;
    said = null;
    announce = false;
    set(instant ? (skip(r.motion) ?? r.motion) : r.motion);
  };
  const flushRemote = () => {
    const w = queuedRemote;
    if (w && motion && !motion.walk && motion.held === null) {
      const instant = queuedInstant;
      queuedRemote = null;
      queuedInstant = false;
      applyRemote(w, instant);
    }
  };
  const ctx = (ownChair = s?.ownChair ?? null) =>
    s && s.grid
      ? {
          grid: s.grid,
          takenSitSpots: blockedSpots(s, motion, ownChair),
          now: o.now(),
          reduced: s.reduced,
          transition: s.transition,
          ...restsOf(s),
        }
      : null;

  /** A move of the member with its write and announcement. */
  const run = (i: MoveIntent, c: NonNullable<ReturnType<typeof ctx>>): MoveOutcome => {
    if (!motion) return { ok: false, reason: "invalid" };
    const r = moveTo(motion, i, c);
    // A step always moves; one that changes nothing is a held key repeating, not a new wish.
    if (r.outcome.ok && i.kind !== "step" && destKey(motion) === destKey(r.motion))
      o.onStay?.(destOf(r.motion));
    if (r.motion !== motion) {
      said = null;
      announce = true;
      const before = motion;
      set(r.motion);
      if (r.outcome.ok) write(before, r.motion);
      if (r.outcome.ok && c.reduced) {
        if (i.kind === "step") pending = true;
        else say(r.motion);
      }
    }
    return r.outcome;
  };

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    get: () => snap,
    sync(i: OwnSync) {
      const wasReduced = s?.reduced ?? false;
      s = i;
      if (i.roomId !== roomId) {
        roomId = i.roomId;
        ownSeed = null;
        queuedRemote = null;
        queuedInstant = false;
        pending = false;
        said = null;
        set(null);
      }
      const v = i.ownSeatId ? i.views[i.ownSeatId] : undefined;
      if (v?.avatarSeed) ownSeed = v.avatarSeed;
      else if (i.ownSeatId === null && i.ownMemberId) ownSeed = i.ownMemberId;
      let m = motion;
      if (i.grid) {
        if (i.reduced && !wasReduced && m) m = skip(m);
        if (i.ownSeatId) {
          const who = whoOf(v);
          if (!m) {
            if (who) m = atSeat(i.ownSeatId, who);
          } else if (m.seatId !== i.ownSeatId) {
            // The move response updates `my` before the room presence: keep the character (it walks from where it
            // stands when the presence move arrives) unless the room already shows the member at the new seat.
            if (who && i.presence?.[i.ownSeatId] === "present") m = atSeat(i.ownSeatId, who);
          } else m = revalidate(m, i.grid);
        } else if (i.lobbyWho) {
          // PRE-16: a seatless member in a lobby is the character at its spawn tile.
          const spawn = lobbyHome(i.grid, i.lobbyWho.seed);
          if (!m || m.seatId !== null) m = spawn ? atLobby(i.lobbyWho, spawn) : null;
          else m = revalidate(m, i.grid);
        } else if (m && m.walk?.mode !== "out") {
          // Checked out and the room no longer shows the member there: nothing left to walk out.
          const here =
            m.seatId !== null &&
            i.presence?.[m.seatId] === "present" &&
            i.views[m.seatId]?.avatarSeed === m.who.seed;
          if (!here) m = null;
        }
      }
      // The seed may have just become known or the room reset: publish that too.
      if (m !== motion) set(m);
      else if (ownSeed !== snap.ownSeed || said !== snap.said) emit();
      if (queuedInstant && ctx() && motion?.seatId === i.ownSeatId) flushRemote();
    },
    intent(i: MoveIntent): MoveOutcome {
      if (i.kind === "face") {
        // The buying pose: a turn only. No announcement, no position write (the server keeps no direction).
        const c = ctx();
        if (!motion || !c) return { ok: false, reason: "invalid" };
        const r = moveTo(motion, i, c);
        if (r.motion !== motion) set(r.motion);
        return r.outcome;
      }
      queuedRemote = null;
      queuedInstant = false;
      const c = ctx();
      if (!c) return { ok: false, reason: "invalid" };
      return run(i, c);
    },
    /**
     * Walks to the own xì dách chair (GAM-16). Already there or on the way: only the write goes again, as the last one
     * may have been lost and the server accepts a repeat.
     */
    toChair(tile: Tile): MoveOutcome {
      queuedRemote = null;
      queuedInstant = false;
      const c = ctx(tileKey(tile));
      if (!motion || !c || !ownsHome(s, motion) || motion.walk?.mode === "out")
        return { ok: false, reason: "invalid" };
      if (destKey(motion) === `sit:${tileKey(tile)}`) {
        o.onDestination?.(destOf(motion));
        return { ok: true };
      }
      return run({ kind: "sit", spot: tile }, c);
    },
    /**
     * Walks to a place the server has given (PRE-17), without writing it. The old holder may still show on it for a
     * moment, so taken spots are ignored; with no path there, the character is placed at once.
     */
    enter(tile: Tile) {
      queuedRemote = null;
      queuedInstant = false;
      const c = ctx();
      if (!motion || !c || motion.walk?.mode === "out") return;
      const r = moveTo(motion, { kind: "sit", spot: tile }, { ...c, takenSitSpots: undefined });
      let next = r.motion;
      if (!r.outcome.ok) {
        const t = walkTarget(c.grid, tile);
        if (!t.ok || t.kind !== "sit") return;
        const rest: Rest = {
          kind: "sit",
          tile,
          dir: t.dir ?? "s",
          ...(t.pose === "stand" ? { pose: "stand" } : {}),
        };
        next = { ...atHome(motion), rest };
      }
      if (next === motion) return;
      said = null;
      announce = true;
      set(next);
      if (!next.walk) say(next);
    },
    release() {
      if (!motion) return;
      const had = motion.held !== null;
      const next = release(motion);
      set(next);
      flushRemote();
      if (pending || (had && !next.walk)) {
        pending = false;
        say(next);
      }
    },
    presence(intents: readonly Intent[], p: PresenceCtx) {
      queuedRemote = null;
      queuedInstant = false;
      for (const intent of intents) {
        const next = presenceMove(motion, intent, {
          ...p,
          takenSitSpots: s?.takenSitSpots,
          now: o.now(),
          ...restsOf(s),
        });
        said = null;
        announce = false;
        set(next);
      }
    },
    /** A presence walk of the member that started before the own seat was known: it continues as the own walk. */
    adopt(walk: ActiveWalk): boolean {
      if (!s?.ownSeatId) return false;
      const base = motion ?? atSeat(s.ownSeatId, walk.who);
      if (!motion?.walk) {
        announce = false;
        set({ ...base, walk });
      }
      return true;
    },
    settle() {
      const c = ctx();
      if (!motion || !c) return;
      const next = settle(motion, c);
      if (next === motion) return;
      const before = motion;
      set(next);
      if (next) write(before, next);
      if (next && !next.walk && next.held === null && announce) say(next);
      flushRemote();
    },
    /** The own entry another tab wrote: walk there (a reset jumps to the seat); held while a walk of this tab runs. */
    adoptRemote(w: PositionWrite, opts?: { instant?: boolean }) {
      const instant = opts?.instant === true;
      if (!motion || !ctx()) {
        // The grid or the own motion is not there yet: keep a first adoption until `sync` has both.
        if (instant) {
          queuedRemote = w;
          queuedInstant = true;
        }
        return;
      }
      if (!ownsHome(s, motion)) return;
      if (motion.walk || motion.held) {
        queuedRemote = w;
        queuedInstant = instant;
      } else applyRemote(w, instant);
    },
    skip() {
      if (motion) set(skip(motion));
    },
  };
}

export type OwnMove = ReturnType<typeof createOwnMove>;

/** The store of one map, and its current state. `onAway` is read per call (always the latest). */
export function useOwnMove(
  onAway: (away: boolean) => void,
  onDestination?: (w: PositionWrite) => void,
  onStay?: (w: PositionWrite) => void,
  onChairArrival?: () => boolean,
) {
  const latest = useRef({ onAway, onDestination, onStay, onChairArrival });
  latest.current = { onAway, onDestination, onStay, onChairArrival };
  const [store] = useState(() =>
    createOwnMove({
      now: () => performance.now(),
      onAway: (a) => latest.current.onAway(a),
      onDestination: (w) => latest.current.onDestination?.(w),
      onStay: (w) => latest.current.onStay?.(w),
      onChairArrival: () => latest.current.onChairArrival?.() ?? false,
    }),
  );
  const snap = useSyncExternalStore(store.subscribe, store.get, store.get);
  return { store, snap };
}

/** Keeps the store in step with the map's room, grid, seat and motion setting. Declare it after `useWalks`. */
export function useOwnSync(store: OwnMove, i: OwnSync) {
  useLayoutEffect(() => {
    store.sync(i);
    // `i` is a fresh object every render; its parts are the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    store,
    i.roomId,
    i.ownSeatId,
    i.ownMemberId,
    i.lobbyWho,
    i.views,
    i.presence,
    i.grid,
    i.takenSitSpots,
    i.ownChair,
    i.reduced,
    i.transition,
    i.codes,
    i.petRests,
  ]);
}
