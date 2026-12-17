"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import type { SeatView } from "@/lib/sprites/layout";
import {
  hiddenSeats,
  isSkipEvent,
  NO_WALKS,
  presenceStep,
  skipAll,
  startWalks,
  type Baseline,
  type Intent,
  type WalkState,
  type Who,
} from "@/lib/sprites/walk";
import { splitIntents } from "@/lib/sprites/move";
import type { PetRests } from "@/lib/sprites/pet-follow";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import type { OwnMove } from "./ownMove";

type Input = {
  roomId: string;
  layout: object;
  presence: Readonly<Record<string, SeatPresence>> | undefined;
  seatViews: Readonly<Record<string, SeatView>>;
  /** The seatless (lobby) members by member id (PRE-16). */
  lobby?: ReadonlyMap<string, Who>;
  grid: WalkGrid | null;
  reduced: boolean;
  /** The atlas has the sit<->stand transition frames (GAME-011). */
  transition: boolean;
  /** The own character's controller: it owns every walk of the member's own seat (GAME-028). */
  own: OwnMove;
  /** The pets' rest tiles (`DrawList.petRests`): a presence walk carries the pet along (GAME-041). */
  petRests?: PetRests;
  /** The rest tiles of the render being committed (a ref); read when a presence walk is planned, wins over `petRests`. */
  getPetRests?: () => PetRests | undefined;
  ownWalking: boolean;
  /** Other members' characters (GAME-032): Esc ends their walks too. */
  remote: {
    skip(): void;
    get(): ReadonlyMap<string, unknown>;
    presence(
      intents: readonly Intent[],
      c: { grid: WalkGrid; reduced: boolean; transition: boolean; busy: number },
    ): void;
  };
  remoteWalking: boolean;
};

/**
 * Walk-in, walk-out and move animations (PRE-07), derived from the changes between two presence answers. Runs in a
 * layout effect so the seats being walked to are hidden before the browser paints the new presence. Esc alone
 * ends every walk at once (the own character's too) (clicks, taps, arrows and drags do not); reduced motion shows the end state.
 */
export function useWalks({
  roomId,
  layout,
  presence,
  seatViews,
  lobby,
  grid,
  reduced,
  transition,
  own,
  petRests,
  getPetRests,
  ownWalking,
  remote,
  remoteWalking,
}: Input) {
  const [state, setState] = useState<WalkState>(NO_WALKS);
  const baseline = useRef<Baseline | null>(null);

  useLayoutEffect(() => {
    const step = presenceStep(baseline.current, {
      roomId,
      layout,
      presence,
      views: seatViews,
      lobby,
    });
    baseline.current = step.baseline;
    if (step.intents.length === 0 || !grid) return;
    // The member's own seat never reaches the presence walks: the controller walks from where the character is.
    const {
      own: mine,
      remote: away,
      others,
    } = splitIntents(step.intents, own.get().ownSeed, new Set(remote.get().keys()));
    if (mine.length > 0) own.presence(mine, { grid, reduced, transition });
    // Another member (the remote store is keyed by member id) standing away from the seat walks out (or moves) from where they stand (GAME-035).
    if (away.length > 0) {
      remote.presence(away, { grid, reduced, transition, busy: state.walks.length });
    }
    if (others.length > 0) {
      setState((s) =>
        startWalks(s, others, grid, performance.now(), {
          reduced,
          transition,
          rests: getPetRests?.() ?? petRests,
        }),
      );
    }
    // A walk starts only from a change of the answer; the grid, views and motion setting are read as of that change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, layout, presence, lobby]);

  useEffect(() => {
    if (reduced) setState(skipAll);
  }, [reduced]);

  // A walk of the member that started before the own seat was known continues as the own walk.
  const ownSeed = own.get().ownSeed;
  useLayoutEffect(() => {
    if (ownSeed === null) return;
    const mine = state.walks.filter((w) => w.seed === ownSeed);
    if (mine.length === 0 || !own.adopt(mine[mine.length - 1])) return;
    setState((s) => ({ walks: s.walks.filter((w) => w.seed !== ownSeed) }));
  }, [ownSeed, state.walks, own]);

  const active = state.walks.length > 0 || ownWalking || remoteWalking;
  useEffect(() => {
    if (!active) return;
    const skip = (e: KeyboardEvent) => {
      if (!isSkipEvent(e)) return;
      setState(skipAll);
      own.skip();
      remote.skip();
    };
    window.addEventListener("keydown", skip, { passive: true });
    return () => {
      window.removeEventListener("keydown", skip);
    };
  }, [active, own, remote]);

  // Keyed by value so a walk that changes nothing for the static layer does not rebuild the draw list.
  const hiddenKey = [...hiddenSeats(state)].sort().join("|");
  const hidden = useMemo(() => new Set(hiddenKey ? hiddenKey.split("|") : []), [hiddenKey]);
  const finish = useCallback(() => setState(skipAll), []);
  return { walks: state.walks, hidden, finish };
}
