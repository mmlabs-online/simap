"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  IDLE_TICK_MS,
  idleFrameKey,
  idleTicking,
  petFrameKey,
  walksDone,
} from "@/lib/sprites/idle";
import { arenaFrameKey, arenaMoves, type ArenaStage } from "@/lib/sprites/arena-painters";
import { petFront } from "./pet-front";
import { nextSince, petKey, type PetRest } from "@/lib/sprites/pet";
import { ambientFrameKey, ambientTicking } from "@/lib/sprites/ambient";
import { layerPainters, type Occluder } from "@/lib/sprites/depth";
import { flyFrameKey, hasFlier } from "@/lib/sprites/pet-fly";
import { petTargets, type PetTarget } from "@/lib/sprites/pet-hit";
import type { AmbientItem, DrawOp, IdleSeat, Rect } from "@/lib/sprites/placement";
import { canvasSize } from "@/lib/sprites/zoom";
import { followKey, motionFrame, type Motion } from "@/lib/sprites/move";
import { walkFrame, walkProgress, type ActiveWalk } from "@/lib/sprites/walk";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import { waveFrameKey, type Wave } from "@/lib/sprites/wave";
import type { Follower } from "@/lib/sprites/follow";
import type { Atlas } from "./loadAtlas";
import { paintWalkers } from "./paint";

type Props = {
  atlas: Atlas;
  walks: readonly ActiveWalk[];
  /** The own character (GAME-028): drawn after the others, never ended by `onDone`; null at its seat. */
  own: Motion | null;
  /** Called when the own walk has reached its end; with `true` when the layer cannot paint (skip, never clear). */
  onOwnSettle: (skip?: boolean) => void;
  /** Called per frame of the own walk with its position in tile units (the camera follows it). */
  onOwnFrame: (x: number, y: number) => void;
  /** Other members' characters (GAME-032): walking, or standing or sitting away from their seat. */
  remote: readonly Motion[];
  /** Called when a remote walk has reached its end; with `true` when the layer cannot paint (skip, never clear). */
  onRemoteSettle: (skip?: boolean) => void;
  /** Present characters that type and blink (VIS-02). */
  idle: readonly IdleSeat[];
  /** Resting pets of the present characters (GAME-040): decorative, drawn with the idle seats; asleep after 60 s. */
  pets?: readonly PetRest[];
  /** The room's walk grid: a standing owner's pet rests on the tile behind them (GAME-041). */
  petGrid?: WalkGrid | null;
  /** The allocated rest of every off-seat owner's pet by owner seed (GAME-041.1). */
  offSeat?: Readonly<Record<string, PetRest>>;
  /** Live `wave` emotes by seat id (SIM-090.2): the 1.2 s wave of a standing character. */
  waves?: ReadonlyMap<string, Wave>;
  /** Steam and screen pulses (GAME-009), at most 8 repaints a second. */
  ambient: readonly AmbientItem[];
  /** The furniture that may hide a character, and the ops drawn over the characters (GAME-029). */
  occluders: readonly Occluder[];
  top: readonly DrawOp[];
  /** Loaded custom images, to erase them by silhouette. */
  images?: (src: string, version: number) => CanvasImageSource | null;
  bounds: Rect;
  zoom: number;
  /** Called once every walk has reached its end (or the layer cannot paint). */
  onDone: () => void;
  /** Called on every draw with where each own and remote character is, for the tags and bubbles that follow them. */
  onFollow?: (followers: readonly Follower[]) => void;
  /** Called on every draw with the pets just drawn (GAME-042), for the buttons that make them clickable; empty when the layer cannot paint. */
  onPets?: (targets: readonly PetTarget[]) => void;
  /** Reduced motion: a flying pet (GAME-046) is shown still. */
  reduced?: boolean;
  /** Called when the layer cannot paint the idle characters. */
  onIdleFail: () => void;
  /** Called when the layer cannot paint the ambient frames. */
  onAmbientFail: () => void;
  /** GAM-11: the fighters' pets and move effects on the arena. */
  arena?: ArenaStage | null;
  /** GAM-11: members whose pet is on the arena and therefore not drawn beside them. */
  hiddenPets?: ReadonlySet<string>;
  /** Called when the layer cannot paint the arena. */
  onArenaFail?: () => void;
};

const NO_WAVES: ReadonlyMap<string, Wave> = new Map();
const NO_PETS: readonly PetRest[] = [];

const subscribeVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};

/**
 * The walking, typing and blinking characters (PRE-07, VIS-02): a second canvas over the room. It repaints per frame
 * while a walk runs, and otherwise only when a present character changes its type or blink frame. The tab hidden stops it.
 */
export function WalkLayer({
  atlas,
  walks,
  own,
  onOwnSettle,
  onOwnFrame,
  remote,
  onRemoteSettle,
  idle,
  pets = NO_PETS,
  petGrid,
  offSeat,
  waves = NO_WAVES,
  ambient,
  occluders,
  top,
  images,
  bounds,
  zoom,
  onDone,
  onFollow,
  onPets,
  reduced = false,
  onIdleFail,
  onAmbientFail,
  arena = null,
  hiddenPets,
  onArenaFail,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef({
    atlas,
    walks,
    own,
    onOwnSettle,
    onOwnFrame,
    remote,
    onRemoteSettle,
    idle,
    pets,
    petGrid,
    offSeat,
    waves,
    ambient,
    occluders,
    top,
    images,
    bounds,
    zoom,
    onDone,
    onFollow,
    onPets,
    reduced,
    onIdleFail,
    onAmbientFail,
    arena,
    hiddenPets,
    onArenaFail,
  });
  latest.current = {
    atlas,
    walks,
    own,
    onOwnSettle,
    onOwnFrame,
    remote,
    onRemoteSettle,
    idle,
    pets,
    petGrid,
    offSeat,
    waves,
    ambient,
    occluders,
    top,
    images,
    bounds,
    zoom,
    onDone,
    onFollow,
    onPets,
    reduced,
    onIdleFail,
    onAmbientFail,
    arena,
    hiddenPets,
    onArenaFail,
  };

  // A layer that goes away takes its pets with it.
  useEffect(() => () => latest.current.onPets?.([]), []);

  const lastKey = useRef("");
  /** When this browser first drew each owner seated (`petKey` -> ms): the sleep delay's start. Memory only (D78, OQ-254). */
  const since = useRef<ReadonlyMap<string, number>>(new Map());
  useLayoutEffect(() => {
    since.current = nextSince(
      since.current,
      pets.map((p) => petKey(p.seatId, p.memberId)),
      performance.now(),
    );
  }, [pets]);

  /** GAME-046: whether any pet of this draw flies (a butterfly: seated, standing or walking owner). */
  const fliersOf = (cur: Pick<Props, "pets" | "own" | "remote" | "walks">) =>
    hasFlier([
      ...(cur.pets ?? []).map((p) => p.prefix),
      cur.own?.who.pet,
      ...cur.remote.map((m) => m.who.pet),
      ...cur.walks.map((w) => w.who.pet),
    ]);

  /** One key for everything that changes frame on a timer: idle seats, ambient items, waves and the arena. */
  const timerKey = (cur: typeof latest.current, now: number) =>
    `${idleFrameKey(cur.idle, now)}|${ambientFrameKey(cur.ambient, now)}|${waveFrameKey(cur.waves, now)}|${petFrameKey(cur.pets, since.current, now)}|${flyFrameKey(fliersOf(cur) && !cur.reduced, Date.now())}|${arenaFrameKey(cur.arena ?? null, { now, clock: Date.now(), still: cur.reduced === true })}`;

  const draw = () => {
    const canvas = ref.current;
    const cur = latest.current;
    if (!canvas) return false;
    const now = performance.now();
    const frames = cur.walks.map((w) => ({ w, f: walkFrame(w, now) }));
    const mine = cur.own ? motionFrame(cur.own, now) : null;
    const theirs = cur.remote.flatMap((m) => (m.walk ? [walkFrame(m.walk, now)] : []));
    lastKey.current = timerKey(cur, now);
    if (cur.onFollow) {
      const followers: Follower[] = [];
      if (cur.own && mine)
        followers.push({ seatId: followKey(cur.own), who: cur.own.who, frame: mine });
      for (const m of cur.remote) {
        const f = motionFrame(m, now);
        if (f) followers.push({ seatId: followKey(m), who: m.who, frame: f });
      }
      cur.onFollow(followers);
    }
    const painters = layerPainters({
      idle: cur.idle,
      ambient: cur.ambient,
      walkers: frames.map(({ w, f }) => ({ id: w.id, who: w.who, frame: f, walk: w })),
      own:
        cur.own && mine
          ? {
              who: cur.own.who,
              frame: mine,
              seatId: cur.own.seatId ?? undefined,
              resting: !cur.own.walk,
              motion: cur.own,
            }
          : null,
      remote: cur.remote,
      occluders: cur.occluders,
      manifest: cur.atlas.manifest,
      now,
      waves: cur.waves,
      pets: cur.pets,
      since: since.current,
      petGrid: cur.petGrid ?? undefined,
      offSeat: cur.offSeat,
      fly: { clock: Date.now(), still: cur.reduced },
      hiddenPets: cur.hiddenPets,
      arena: cur.arena,
      front: (key) => petFront(cur.atlas, key),
    });
    const ok = paintWalkers(canvas, cur.atlas, cur.bounds, cur.zoom, painters, undefined, {
      top: cur.top,
      images: cur.images,
    });
    cur.onPets?.(ok ? petTargets(painters, cur.own?.seatId ?? undefined) : []);
    if (!ok) {
      if (cur.idle.length > 0) cur.onIdleFail();
      if (cur.ambient.length > 0) cur.onAmbientFail();
      if (cur.arena) cur.onArenaFail?.();
      if (cur.walks.length > 0) cur.onDone();
      if (cur.own?.walk) cur.onOwnSettle(true);
      if (theirs.length > 0) cur.onRemoteSettle(true);
      return false;
    }
    let again = false;
    if (cur.walks.length > 0) {
      if (walksDone(frames.map(({ f }) => f))) cur.onDone();
      else again = true;
    }
    if (cur.own?.walk && mine) {
      cur.onOwnFrame(mine.x, mine.y);
      if (mine.done) cur.onOwnSettle();
      else {
        // A held key chains at the owner's end, while the pet is still on its bridge (GAME-041).
        if (cur.own.held && walkProgress(cur.own.walk, now).phase === "petTail") cur.onOwnSettle();
        again = true;
      }
    }
    if (theirs.length > 0) {
      if (theirs.some((f) => f.done)) cur.onRemoteSettle();
      else again = true;
    }
    return again;
  };

  // The first frame is painted before the browser paints, so the walker is there the moment the seat is hidden.
  useLayoutEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    walks,
    own,
    remote,
    idle,
    pets,
    petGrid,
    offSeat,
    waves,
    ambient,
    bounds,
    zoom,
    reduced,
    atlas,
    arena,
    hiddenPets,
    // The cards of the xì dách table change them.
    occluders,
  ]);

  // The own walk object changes when a held key chains the next step, so the loop restarts with it.
  const ownWalk = own?.walk ?? null;
  const remoteWalkKey = remote.map((m) => (m.walk ? `${followKey(m)}:${m.walk.t0}` : "")).join("|");
  const walking = walks.length > 0 || ownWalk !== null || remote.some((m) => m.walk !== null);
  useEffect(() => {
    if (!walking) return;
    let id = 0;
    const loop = () => {
      if (draw()) id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walking, ownWalk, remoteWalkKey]);

  const hidden = useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  );
  const ticking =
    idleTicking({ seats: idle.length, hidden }) ||
    ambientTicking({ items: ambient.length, hidden }) ||
    (waves.size > 0 && !hidden) ||
    (pets.length > 0 && !hidden) ||
    (arena !== null && arenaMoves(arena) && !reduced && !hidden) ||
    (fliersOf({ pets, own, remote, walks }) && !reduced && !hidden);
  useEffect(() => {
    if (!ticking) return;
    draw();
    // While a walk runs the rAF loop repaints at up to 60 fps (PRE-07) and the ambient frames ride along; otherwise
    // paint only when a frame changed. Ambient frames change on a 125 ms grid: at most 8 repaints a second from them.
    const id = setInterval(() => {
      const cur = latest.current;
      if (
        cur.walks.length === 0 &&
        !cur.own?.walk &&
        !cur.remote.some((m) => m.walk) &&
        timerKey(cur, performance.now()) !== lastKey.current
      ) {
        draw();
      }
    }, IDLE_TICK_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticking]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0"
      style={{
        width: canvasSize(bounds, zoom).w,
        height: canvasSize(bounds, zoom).h,
        imageRendering: "pixelated",
      }}
    />
  );
}
