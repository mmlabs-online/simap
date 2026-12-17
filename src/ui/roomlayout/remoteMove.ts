"use client";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import type { SeatView } from "@/lib/sprites/layout";
import type { Motion } from "@/lib/sprites/move";
import type { PetOwner, PetRests } from "@/lib/sprites/pet-follow";
import {
  presenceRemote,
  reconcile,
  revalidateRemote,
  settleRemote,
  skipRemote,
  type RemoteTarget,
} from "@/lib/sprites/remote";
import type { Intent, Who } from "@/lib/sprites/walk";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import { whoOf } from "./ownMove";

export type RemoteSync = {
  roomId: string;
  /** `null` until the positions are read: nothing is drawn away from its seat and no seat counts as seen yet. */
  targets: Readonly<Record<string, RemoteTarget>> | null;
  presence: Readonly<Record<string, SeatPresence>> | undefined;
  views: Readonly<Record<string, SeatView>>;
  /** The seatless (lobby) members by member id, drawn at their spawn tile (PRE-16). */
  lobby?: ReadonlyMap<string, Who>;
  /** The own member id: its lobby character belongs to the own store, not this one. */
  ownMemberId?: string | null;
  grid: WalkGrid | null;
  reduced: boolean;
  transition: boolean;
  /** Walks already running on the layer (presence walks): they share the walker budget. */
  busy: number;
  /** The pets' rest tiles (`DrawList.petRests`): remote walks carry the pet along (GAME-041). */
  petRests?: PetRests;
  /** The rest tiles of the render being committed (a ref read when a walk is planned); wins over `petRests`. */
  getPetRests?: () => PetRests | undefined;
  /** The owners with a pet that rest off their seat, as of the render being committed: the off-seat allocator's input (GAME-041.1). */
  getPetOwners?: () => readonly PetOwner[] | undefined;
};

const restsOf = (
  s: Pick<RemoteSync, "petRests" | "getPetRests" | "getPetOwners"> | null | undefined,
) => {
  const rests = s?.getPetRests?.() ?? s?.petRests;
  const owners = s?.getPetOwners?.();
  return rests || owners ? { pets: { rests: rests ?? {}, owners } } : {};
};

type Motions = ReadonlyMap<string, Motion>;
const NONE: Motions = new Map();

const sameMap = (a: Motions, b: Motions) =>
  a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

/**
 * Other members' characters (GAME-032): one store per map. It turns the server's positions into motions and never calls
 * the API. No timers: the clock is read per call, and the walk layer calls `settle` when a frame is done.
 */
export function createRemoteMoves(o: { now: () => number }) {
  let motions: Motions = NONE;
  let s: RemoteSync | null = null;
  // Members seen present with the positions read: only their new targets walk; any other target is placed (reload).
  let known: ReadonlySet<string> = new Set();
  const subs = new Set<() => void>();
  const set = (next: Motions) => {
    if (sameMap(next, motions)) return;
    motions = next;
    subs.forEach((f) => f());
  };
  const ctx = () =>
    s?.grid
      ? {
          grid: s.grid,
          now: o.now(),
          reduced: s.reduced,
          transition: s.transition,
          ...restsOf(s),
        }
      : null;

  return {
    subscribe(f: () => void) {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    get: () => motions,
    sync(i: RemoteSync) {
      const prevSync = s;
      s = i;
      if (!i.grid || i.roomId !== prevSync?.roomId) {
        set(NONE);
        known = new Set();
        if (!i.grid) return;
      }
      let prev = motions;
      if (i.reduced && prevSync && !prevSync.reduced) prev = skipRemote(prev);
      prev = revalidateRemote(prev, i.grid);
      const roster = new Map<string, { seatId: string | null; who: Who }>();
      for (const [seatId, p] of Object.entries(i.presence ?? {})) {
        const who = p === "present" ? whoOf(i.views[seatId]) : null;
        if (who) roster.set(who.seed, { seatId, who });
      }
      for (const [memberId, who] of i.lobby ?? []) {
        if (memberId !== i.ownMemberId) roster.set(memberId, { seatId: null, who });
      }
      // The own lobby character is the own store's: drop a remote one of the same member (it was drawn before the id was known).
      if (i.ownMemberId && prev.get(i.ownMemberId)?.seatId === null) {
        const rest = new Map(prev);
        rest.delete(i.ownMemberId);
        prev = rest;
      }
      const seen = known;
      if (i.targets) known = new Set(roster.keys());
      set(
        reconcile(
          prev,
          { targets: i.targets ?? {}, roster, known: seen },
          {
            grid: i.grid,
            now: o.now(),
            reduced: i.reduced,
            transition: i.transition,
            busy: i.busy,
            ...restsOf(i),
          },
        ),
      );
    },
    /**
     * Check-out and move of characters standing away from their seat (GAME-035): they walk from where they stand.
     * `busy`: the walks already running on the layer (they share the walker budget).
     */
    presence(
      intents: readonly Intent[],
      p: { grid: WalkGrid; reduced: boolean; transition: boolean; busy: number },
    ) {
      set(
        presenceRemote(motions, intents, {
          ...p,
          now: o.now(),
          ...restsOf(s),
        }),
      );
    },
    settle() {
      const c = ctx();
      if (c) set(settleRemote(motions, c));
    },
    skip() {
      set(skipRemote(motions));
    },
  };
}

export type RemoteMoves = ReturnType<typeof createRemoteMoves>;

/** The store of one map and the motions it holds. */
export function useRemoteMoves() {
  const [store] = useState(() => createRemoteMoves({ now: () => performance.now() }));
  const motions = useSyncExternalStore(store.subscribe, store.get, store.get);
  return { store, motions };
}

/** Keeps the store in step with the map's room, positions, grid and motion setting. Declare it after `useWalks`. */
export function useRemoteSync(store: RemoteMoves, i: RemoteSync) {
  useLayoutEffect(() => {
    store.sync(i);
    // `i` is a fresh object every render; its parts are the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    store,
    i.roomId,
    i.targets,
    i.presence,
    i.views,
    i.lobby,
    i.ownMemberId,
    i.grid,
    i.reduced,
    i.transition,
    i.busy,
    i.petRests,
  ]);
}
