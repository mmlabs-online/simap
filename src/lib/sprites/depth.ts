import { characterOfView } from "@/lib/character-look/resolve";
import { ambientPainters, type PulseOp } from "./ambient";
import { arenaPainters, type ArenaStage } from "./arena-painters";
import type { Front } from "./silhouette";
import { idlePainters } from "./idle";
import { followKey, motionFrame, type Motion } from "./move";
import { offSeatRests, petFrame, petRestFrame, type PetFrame } from "./pet-follow";
import {
  isAsleep,
  isFlyingPet,
  petOps,
  petPoseOps,
  zzzOps,
  ZZZ_FRAMES,
  ZZZ_FRAME_MS,
  type PetRest,
  type PixelOp,
} from "./pet";
import { flyOps, type FlyAnchor } from "./pet-fly";
import { fnv1a } from "./avatar";
import { ambientIndex } from "./ambient";
import { TILE, type AmbientItem, type DrawOp, type IdleSeat, type Rect } from "./placement";
import type { SpriteManifest } from "./types";
import type { WalkGrid } from "./walk-path";
import { walkerOps, type ActiveWalk, type Who, type WalkFrame } from "./walk";
import { wavingPose, type Wave } from "./wave";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/**
 * A piece of furniture that may hide a character (GAME-029): `baseY` is the pixel line under its front row,
 * `(row + 1) * TILE`. A character whose feet are above that line is behind it.
 */
export type Occluder = { baseY: number; op: DrawOp };

/** One entry of the overlay canvas's depth order. `mask` is erased right after the entry is drawn. */
export type DepthPainter = {
  id: string;
  kind: "character" | "ambient" | "pet";
  baseY: number;
  ops: readonly (FrameOp | PulseOp | PixelOp)[];
  alpha: number;
  mask?: readonly DrawOp[];
};

/** The union of the ops' boxes, or null for no ops. */
export function opsRect(ops: readonly Rect[]): Rect | null {
  if (ops.length === 0) return null;
  const x = Math.min(...ops.map((o) => o.x));
  const y = Math.min(...ops.map((o) => o.y));
  const right = Math.max(...ops.map((o) => o.x + o.w));
  const bottom = Math.max(...ops.map((o) => o.y + o.h));
  return { x, y, w: right - x, h: bottom - y };
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * The occluders in front of a character: their line is strictly below the feet (on the same row the character is in
 * front) and their box meets the character's box.
 */
export function masksFor(occluders: readonly Occluder[], feetY: number, rect: Rect): DrawOp[] {
  return occluders.filter((o) => o.baseY > feetY && overlaps(o.op, rect)).map((o) => o.op);
}

/** A character at a tile position (`x`/`y` unrounded, so depth does not jump mid-step) as a depth painter. */
export function characterPainter(
  manifest: SpriteManifest,
  id: string,
  who: Who,
  frame: Pick<WalkFrame, "pose" | "x" | "y" | "bob" | "alpha">,
  occluders: readonly Occluder[],
): DepthPainter {
  const ops = walkerOps(manifest, who, frame.pose, frame.x, frame.y, frame.bob);
  const rect = opsRect(ops);
  const baseY = (frame.y + 1) * TILE;
  return {
    id,
    kind: "character",
    baseY,
    ops,
    alpha: frame.alpha,
    mask: rect ? masksFor(occluders, baseY, rect) : [],
  };
}

/**
 * A resting pet (GAME-040) as depth painters: its shadow and frame, masked by the furniture in front of it, and while it
 * sleeps a "zzz" painter above it (unmasked, so furniture never cuts the glyph). Nothing when the frame is missing.
 */
export function petPainters(
  manifest: SpriteManifest,
  rest: PetRest,
  sleeping: boolean,
  occluders: readonly Occluder[],
  now: number,
): DepthPainter[] {
  const ops = petOps(manifest, rest, sleeping);
  const rect = opsRect(ops);
  if (!rect) return [];
  const baseY = (rest.tileY + 1) * TILE;
  const out: DepthPainter[] = [
    {
      id: `pet:${rest.seatId}`,
      kind: "pet",
      baseY,
      ops,
      alpha: 1,
      mask: masksFor(occluders, baseY, rect),
    },
  ];
  if (sleeping) {
    const frame = ambientIndex(ZZZ_FRAMES, ZZZ_FRAME_MS, now, fnv1a(rest.memberId));
    out.push({
      id: `zzz:${rest.seatId}`,
      kind: "ambient",
      baseY,
      ops: zzzOps(rect.x, rect.y, frame),
      alpha: 1,
    });
  }
  return out;
}

/**
 * The pet of a walking, standing or sitting owner (GAME-041) as a depth painter, masked by the furniture in front of it.
 * Its depth line follows its unrounded tile row, so it passes behind and in front of its owner without a jump.
 */
export function followPetPainter(
  manifest: SpriteManifest,
  id: string,
  prefix: string,
  frame: PetFrame,
  occluders: readonly Occluder[],
): DepthPainter[] {
  const ops = petPoseOps(manifest, prefix, frame.pose, frame.x, frame.y, frame.dx);
  const rect = opsRect(ops);
  if (!rect) return [];
  // PRE-17: a small pet at its owner's feet is drawn in front; a big one would hide its owner, so it stays behind.
  const front = frame.front && ops[ops.length - 1].h <= TILE / 2;
  const baseY = (frame.y + 1) * TILE + (front ? 0.5 : 0);
  return [
    {
      id: `petw:${id}`,
      kind: "pet",
      baseY,
      ops,
      alpha: frame.alpha,
      mask: masksFor(occluders, baseY, rect),
    },
  ];
}

/**
 * A flying pet (GAME-046) as depth painters: its shadow on the owner's ground line (before the owner) and its body, which
 * orbits the head: the near half (`front`) sorts just after the owner, the far half just before. Both are masked by the
 * furniture in front of the owner's row. Nothing when the frame is missing.
 */
export function flyPainters(
  manifest: SpriteManifest,
  id: string,
  prefix: string,
  at: FlyAnchor,
  seed: string,
  clock: number | null,
  ownerBaseY: number,
  alpha: number,
  occluders: readonly Occluder[],
): DepthPainter[] {
  const { shadow, body, front } = flyOps(manifest, prefix, at, seed, clock);
  if (!body) return [];
  const out: DepthPainter[] = [];
  if (shadow) {
    out.push({
      id: `flyshadow:${id}`,
      kind: "pet",
      baseY: ownerBaseY,
      ops: [shadow],
      alpha,
      mask: masksFor(occluders, ownerBaseY, shadow),
    });
  }
  out.push({
    id,
    kind: "pet",
    baseY: front ? ownerBaseY + 0.5 : ownerBaseY,
    ops: [body],
    alpha,
    mask: masksFor(occluders, ownerBaseY, body),
  });
  return out;
}

/** Back to front: by `baseY`, then pets, characters, ambient (ambient lands on top on a tie), then id. */
export function sortPainters<T extends Pick<DepthPainter, "id" | "kind" | "baseY">>(
  painters: readonly T[],
): T[] {
  const kindRank = (p: T) => (p.kind === "pet" ? 0 : p.kind === "character" ? 1 : 2);
  return [...painters].sort(
    (a, b) =>
      a.baseY - b.baseY || kindRank(a) - kindRank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** Every painter of the overlay canvas in one depth order: idle seats, ambient items, walkers and the own character. */
export function layerPainters(o: {
  idle: readonly IdleSeat[];
  ambient: readonly AmbientItem[];
  walkers: readonly { id: string; who: Who; frame: WalkFrame; walk?: ActiveWalk }[];
  /** `resting` (no walk) and the key of `motion` tell a standing own character which wave is its own (SIM-090.2). */
  own: {
    who: Who;
    frame: WalkFrame;
    resting?: boolean;
    /** The own motion: its pet follows the walk, or rests beside a standing or sitting owner (GAME-041). */
    motion?: Motion;
  } | null;
  /** Other members' characters (GAME-032): a walk, or a standing or sitting rest; a seat rest draws nothing. */
  remote?: readonly Motion[];
  occluders: readonly Occluder[];
  manifest: SpriteManifest;
  now: number;
  /** Live `wave` emotes by seat id, or member id in a lobby (SIM-090.2, SIM-249): standing characters at rest and desk-only seats wave; seated ones facing front wave too (SIM-090.3). */
  waves?: ReadonlyMap<string, Wave>;
  /** Resting pets (GAME-040) and when each owner was drawn seated (`petKey` -> ms), for the sleep delay. */
  pets?: readonly PetRest[];
  since?: ReadonlyMap<string, number>;
  /** The walk grid of the room: a standing owner's pet needs it for the tile behind (GAME-041). */
  petGrid?: WalkGrid;
  /** The allocated rest of every off-seat owner's pet by owner seed (GAME-041.1); a rest also in `pets` is drawn by `petPainters`. */
  offSeat?: Readonly<Record<string, PetRest>>;
  /** GAME-046: the wall clock (ms) of a flying pet's circle, and whether it is still (reduced motion). Defaults: `now`, moving. */
  fly?: { clock: number; still: boolean };
  /** GAM-11: the member ids whose pet is on the arena and therefore not drawn beside them. */
  hiddenPets?: ReadonlySet<string>;
  /** GAM-11: the two fighters' pets and the move effects on the arena. */
  arena?: ArenaStage | null;
  /** GAM-11: the visible front of a pet frame, so the fighters touch; without it a part of the frame counts. */
  front?: (key: string) => Front | null;
}): DepthPainter[] {
  const { manifest, occluders } = o;
  const flyClock = o.fly?.still ? null : (o.fly?.clock ?? o.now);
  const idle = idlePainters(o.idle, o.now, manifest, o.waves).map((p) => ({
    ...p,
    kind: "character" as const,
  }));
  const walkerPainters = o.walkers.map((w) =>
    characterPainter(manifest, w.id, w.who, w.frame, occluders),
  );
  const all: DepthPainter[] = [
    ...idle,
    ...ambientPainters(o.ambient, o.now, manifest).map((p) => ({
      ...p,
      kind: "ambient" as const,
    })),
    ...walkerPainters,
    ...(o.arena
      ? arenaPainters(o.arena, {
          manifest,
          occluders,
          now: o.now,
          clock: o.fly?.clock ?? o.now,
          still: o.fly?.still === true,
          front: o.front,
        })
      : []),
  ];
  /** A pet that follows its owner's walk, or sits still beside a standing or sitting owner; none at the seat (the static layer draws it). */
  const follow = (
    id: string,
    who: Who,
    walk: ActiveWalk | null | undefined,
    rest: Motion | null,
    owner?: { painter: DepthPainter; frame: WalkFrame },
  ) => {
    if (!who.pet || o.hiddenPets?.has(who.seed)) return;
    if (isFlyingPet(who.pet)) {
      if (owner) {
        const { painter, frame } = owner;
        all.push(
          ...flyPainters(
            manifest,
            `petw:${id}`,
            who.pet,
            { x: frame.x, y: frame.y, headY: opsRect(painter.ops)?.y ?? frame.y * TILE },
            who.seed,
            flyClock,
            painter.baseY,
            frame.alpha,
            occluders,
          ),
        );
      }
      return;
    }
    let frame: PetFrame | null = null;
    if (walk) frame = petFrame(walk, o.now);
    else if (rest) {
      const r = o.offSeat
        ? o.offSeat[who.seed]
        : o.petGrid
          ? offSeatRests([rest], o.petGrid, undefined)[who.seed]
          : undefined;
      if (r && o.pets?.some((p) => p.seatId === r.seatId && p.memberId === r.memberId)) return;
      frame = petRestFrame(rest, r);
    }
    if (frame) all.push(...followPetPainter(manifest, id, who.pet, frame, occluders));
  };
  o.walkers.forEach((w, i) =>
    follow(w.id, w.who, w.walk, null, { painter: walkerPainters[i], frame: w.frame }),
  );
  const idleOf = new Map(idle.map((p) => [p.id, p]));
  for (const p of o.pets ?? []) {
    if (o.hiddenPets?.has(p.memberId)) continue;
    if (isFlyingPet(p.prefix)) {
      const owner = idleOf.get(p.seatId);
      all.push(
        ...flyPainters(
          manifest,
          `pet:${p.seatId}`,
          p.prefix,
          { x: p.x, y: p.y, headY: (owner && opsRect(owner.ops)?.y) ?? p.y * TILE },
          p.memberId,
          flyClock,
          owner?.baseY ?? (p.y + 1) * TILE,
          1,
          occluders,
        ),
      );
    } else all.push(...petPainters(manifest, p, isAsleep(o.since, p, o.now), occluders, o.now));
  }
  /** A resting standing or front-facing seated character waves in place; a walking one never does. */
  const waving = (who: Who, frame: WalkFrame, key: string | undefined, resting: boolean) => {
    const wave = key === undefined ? undefined : o.waves?.get(key);
    if (!resting || !wave) return frame;
    return {
      ...frame,
      pose: wavingPose(frame.pose, characterOfView(who, who.seed), manifest, wave, o.now),
    };
  };
  for (const m of o.remote ?? []) {
    const frame = motionFrame(m, o.now);
    if (frame) {
      const f = waving(m.who, frame, followKey(m), m.walk === null);
      const painter = characterPainter(manifest, `remote:${followKey(m)}`, m.who, f, occluders);
      all.push(painter);
      follow(`remote:${followKey(m)}`, m.who, m.walk, m, { painter, frame: f });
    } else follow(`remote:${followKey(m)}`, m.who, m.walk, m);
  }
  if (o.own) {
    const key = o.own.motion && followKey(o.own.motion);
    const f = waving(o.own.who, o.own.frame, key, o.own.resting === true);
    const painter = characterPainter(manifest, "own", o.own.who, f, occluders);
    all.push(painter);
    follow("own", o.own.who, o.own.motion?.walk, o.own.motion ?? null, { painter, frame: f });
  }
  return sortPainters(all);
}
