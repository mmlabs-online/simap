import type { AvatarLook, AvatarView } from "./avatar";
import type { DrawOp } from "./placement";
import type { Direction, SpriteFrame, SpriteManifest } from "./types";

/** Layers of a character, bottom to top (VIS-01). An empty slot draws nothing. */
export const SLOTS = [
  "shadow",
  "body",
  "pants",
  "top",
  "head",
  "face",
  "hair",
  "headwear",
  "hand",
] as const;
export type Slot = (typeof SLOTS)[number];

export type Anim = "stand" | "walk" | "sit";
export type Pose = { anim: Anim; dir: Direction; frame: number };
export type HairMode = "full" | "trim" | "hidden";

/** What a character wears. `item: null` draws the base layer of the slot (today's art). */
export type CharacterLook = {
  skin: string;
  hair: string;
  style: number;
  top: { item: string | null; colour: string } | null;
  pants: { item: string | null; colour: string } | null;
  face: string | null;
  headwear: { item: string; hairMode: HairMode } | null;
  hand: string | null;
};

/** One layer to draw; `dx`/`dy` are relative to the character's 32 px cell, `flip` draws it mirrored in its box. */
export type CharacterOp = {
  slot: Slot;
  key: string;
  dx: number;
  dy: number;
  w: number;
  h: number;
  flip: boolean;
  tint: string | null;
};

export function fromAvatarLook(l: AvatarLook): CharacterLook {
  return {
    skin: l.skin,
    hair: l.hair,
    style: l.style,
    top: { item: null, colour: l.shirt },
    pants: null,
    face: null,
    headwear: null,
    hand: null,
  };
}

/** The seated pose of the old front/back views. */
export function viewPose(view: AvatarView): Pose {
  return { anim: "sit", dir: view === "back" ? "n" : "s", frame: 0 };
}

type Candidate = { key: string; flip: boolean };

const poseSuffix = (p: Pose, dir: Direction) =>
  p.anim === "walk" ? `walk.${dir}.${p.frame}` : `${p.anim}.${dir}`;

/** A key built per direction; the `w` direction tries its own key, then the `e` key mirrored. */
function perDir(dir: Direction, build: (d: Direction) => string): Candidate[] {
  return dir === "w"
    ? [
        { key: build("w"), flip: false },
        { key: build("e"), flip: true },
      ]
    : [{ key: build(dir), flip: false }];
}

/** Candidate keys of a pose slot, best first: item pose, item base pose, base pose, alias, base stand, legacy view. */
export function candidateKeys(
  pose: Pose,
  item: string | null,
  base: string | null,
  itemPrefix: string | null,
): Candidate[] {
  const out: Candidate[] = [];
  const base0 = pose.anim === "stand" ? null : (d: Direction) => `stand.${d}`;
  if (item !== null && itemPrefix) {
    out.push(...perDir(pose.dir, (d) => `${itemPrefix}.${poseSuffix(pose, d)}`));
    if (base0) out.push(...perDir(pose.dir, (d) => `${itemPrefix}.${base0(d)}`));
  }
  if (base) {
    out.push(...perDir(pose.dir, (d) => `${base}.${poseSuffix(pose, d)}`));
    if (pose.anim === "sit" && pose.dir === "s") out.push({ key: `${base}.front`, flip: false });
    if (pose.anim === "sit" && pose.dir === "n") out.push({ key: `${base}.back`, flip: false });
    if (base0) out.push(...perDir(pose.dir, (d) => `${base}.${base0(d)}`));
    out.push({ key: `${base}.${pose.dir === "n" ? "back" : "front"}`, flip: false });
  }
  return out;
}

function hairCandidates(look: CharacterLook, pose: Pose, mode: HairMode): Candidate[] {
  const p = `avatar.hair.${look.style}`;
  if (mode === "hidden") return [];
  if (mode === "trim") return perDir(pose.dir, (d) => `${p}.trim.${d}`);
  const out = perDir(pose.dir, (d) => `${p}.${d}`);
  if (pose.anim === "walk") out.push(...perDir(pose.dir, (d) => `${p}.walk.${d}.${pose.frame}`));
  out.push({ key: `${p}.${pose.dir === "n" ? "back" : "front"}`, flip: false });
  return out;
}

const own = (m: SpriteManifest | undefined, key: string): SpriteFrame | null => {
  const frames = m?.frames;
  return frames && Object.hasOwn(frames, key) ? frames[key] : null;
};

function firstFound(
  m: SpriteManifest,
  list: Candidate[],
): { key: string; flip: boolean; frame: SpriteFrame } | null {
  for (const c of list) {
    const frame = own(m, c.key);
    if (frame) return { ...c, frame };
  }
  return null;
}

/**
 * The ops of a character in slot order, and the first candidate key of each requested slot that resolved to
 * nothing. A missing frame follows the fallback chain; the result never throws.
 */
export function resolveCharacter(
  look: CharacterLook,
  pose: Pose,
  manifest: SpriteManifest,
): { ops: CharacterOp[]; missing: string[] } {
  const ops: CharacterOp[] = [];
  const missing: string[] = [];
  const tile = manifest?.tile ?? 32;
  const mode: HairMode = look.headwear?.hairMode ?? "full";

  const candidates: Record<Slot, Candidate[] | null> = {
    shadow: [{ key: "avatar.shadow", flip: false }],
    body: candidateKeys(pose, null, "avatar.body", null),
    pants: look.pants
      ? candidateKeys(pose, look.pants.item, "avatar.pants", `avatar.pants.${look.pants.item}`)
      : null,
    top: look.top
      ? candidateKeys(pose, look.top.item, "avatar.shirt", `avatar.top.${look.top.item}`)
      : null,
    head: perDir(pose.dir, (d) => `avatar.head.${d}`),
    face: look.face ? perDir(pose.dir, (d) => `avatar.face.${look.face}.${d}`) : null,
    hair: hairCandidates(look, pose, mode),
    headwear: look.headwear
      ? perDir(pose.dir, (d) => `avatar.headwear.${look.headwear!.item}.${d}`)
      : null,
    hand: look.hand ? candidateKeys(pose, look.hand, null, `avatar.hand.${look.hand}`) : null,
  };
  const tints: Record<Slot, string | null> = {
    shadow: null,
    body: look.skin,
    pants: look.pants?.colour ?? null,
    top: look.top?.colour ?? null,
    head: look.skin,
    face: null,
    hair: look.hair,
    headwear: null,
    hand: null,
  };
  const reported = new Set<Slot>(["body", "pants", "top", "face", "headwear", "hand"]);
  if (mode === "full") reported.add("hair");

  let headAt: { x: number; y: number; flipped: boolean } | null = null;
  for (const slot of SLOTS) {
    const list = candidates[slot];
    if (!list || list.length === 0) continue;
    const hit = firstFound(manifest, list);
    if (!hit) {
      if (reported.has(slot)) missing.push(list[0].key);
      continue;
    }
    const { frame, flip } = hit;
    if (slot === "body" && frame.head) {
      headAt = {
        x: frame.anchor[0] + frame.head[0],
        y: frame.anchor[1] + frame.head[1],
        flipped: flip,
      };
    }
    const grouped = slot === "head" || slot === "face" || slot === "hair" || slot === "headwear";
    let dx: number;
    let dy: number;
    if (grouped && headAt) {
      dx = headAt.flipped ? tile - headAt.x - frame.w : headAt.x;
      dy = headAt.y;
    } else {
      dx = flip ? tile - frame.anchor[0] - frame.w : frame.anchor[0];
      dy = frame.anchor[1];
    }
    ops.push({ slot, key: hit.key, dx, dy, w: frame.w, h: frame.h, flip, tint: tints[slot] });
  }
  return { ops, missing };
}

export function characterOps(
  look: CharacterLook,
  pose: Pose,
  manifest: SpriteManifest,
): CharacterOp[] {
  return resolveCharacter(look, pose, manifest).ops;
}

/** Frame draw ops at the pixel position of the character's cell; `flip` is set only on mirrored layers. */
export function toFrameOps(
  ops: readonly CharacterOp[],
  px: number,
  py: number,
): Extract<DrawOp, { type: "frame" }>[] {
  return ops.map((o) => ({
    type: "frame",
    layer: "avatar",
    key: o.key,
    tint: o.tint,
    x: px + o.dx,
    y: py + o.dy,
    w: o.w,
    h: o.h,
    ...(o.flip ? { flip: true } : {}),
  }));
}
