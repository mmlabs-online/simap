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

/** `trans` is the one-frame sit<->stand half-crouch (GAME-011); `wave` is the 2-frame front-facing wave (SIM-090.2), `sitwave` its seated variant (SIM-090.3). */
export type Anim = "stand" | "walk" | "sit" | "type" | "trans" | "wave" | "sitwave";
/** `blink` draws the head layer's closed-eyes frame (VIS-02); it is a flag because it goes with `type`, `sit` or `stand`. */
export type Pose = { anim: Anim; dir: Direction; frame: number; blink?: boolean };
export type HairMode = "full" | "trim" | "hidden";

/** Tint of an item that is not recolourable: the remap of white equals the art's own greys (identity). */
export const NO_RECOLOUR = "#ffffff";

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

/** The still pose of a seat's spot: seated at a chair, standing at a desk-only seat's standing tile. */
export function restPose(spot: { dir: Direction; pose: "sit" | "stand" }): Pose {
  return { anim: spot.pose, dir: spot.dir, frame: 0 };
}

/** True when the manifest has its own body and shirt `trans` frame for every direction (`w` may mirror `e`); without them the transition is skipped. */
export function hasTransition(manifest: SpriteManifest | undefined): boolean {
  return (["s", "e", "n", "w"] as const).every((d) =>
    ["body", "shirt"].every(
      (l) =>
        own(manifest, `avatar.${l}.trans.${d}`) ||
        (d === "w" && own(manifest, `avatar.${l}.trans.e`)),
    ),
  );
}

/**
 * True when `look` can wave (`anim` "wave": standing, "sitwave": seated, SIM-090.3): the manifest has its own body `<anim>.s.0/1`, and the worn top and hand item each have their
 * own wave frames (the base shirt for `item: null`). Pants are not checked (the legs do not change). An unloaded
 * uploaded top counts as the base shirt.
 */
export function hasWave(
  look: CharacterLook,
  manifest: SpriteManifest | undefined,
  anim: "wave" | "sitwave" = "wave",
): boolean {
  const both = (prefix: string) => [0, 1].every((f) => own(manifest, `${prefix}.${anim}.s.${f}`));
  if (!both("avatar.body")) return false;
  const l = manifest ? withLoadedItems(look, manifest) : look;
  if (l.top && !both(l.top.item === null ? "avatar.shirt" : `avatar.top.${l.top.item}`))
    return false;
  return l.hand === null || both(`avatar.hand.${l.hand}`);
}

/** The seated pose of the old front/back views. */
export function viewPose(view: AvatarView): Pose {
  return { anim: "sit", dir: view === "back" ? "n" : "s", frame: 0 };
}

type Candidate = { key: string; flip: boolean };

const poseSuffix = (p: Pose, dir: Direction) =>
  p.anim === "walk" || p.anim === "type" || p.anim === "wave" || p.anim === "sitwave"
    ? `${p.anim}.${dir}.${p.frame}`
    : `${p.anim}.${dir}`;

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
  if (pose.anim === "type") {
    // Type frame 0 is the sit frame; frame 1 falls back to it when no type art exists.
    const sit: Pose = { ...pose, anim: "sit", frame: 0 };
    if (pose.frame < 1) return candidateKeys(sit, item, base, itemPrefix);
    const typed: Candidate[] = [];
    if (item !== null && itemPrefix) {
      typed.push(...perDir(pose.dir, (d) => `${itemPrefix}.${poseSuffix(pose, d)}`));
    }
    if (base) typed.push(...perDir(pose.dir, (d) => `${base}.${poseSuffix(pose, d)}`));
    return [...typed, ...candidateKeys(sit, item, base, itemPrefix)];
  }
  if (pose.anim === "sitwave") {
    // A layer without seated wave art draws its sit frame (never a standing sprite at the seated anchor).
    const sit: Pose = { ...pose, anim: "sit", frame: 0 };
    const waved: Candidate[] = [];
    if (item !== null && itemPrefix) {
      waved.push(...perDir(pose.dir, (d) => `${itemPrefix}.${poseSuffix(pose, d)}`));
    }
    if (base) waved.push(...perDir(pose.dir, (d) => `${base}.${poseSuffix(pose, d)}`));
    return [...waved, ...candidateKeys(sit, item, base, itemPrefix)];
  }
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
    // The placeholder `stand.<d>` is the `walk.<d>.0` drawing, so that key is the legacy stand frame.
    if (pose.anim !== "walk") out.push(...perDir(pose.dir, (d) => `${base}.walk.${d}.0`));
    out.push({ key: `${base}.${pose.dir === "n" ? "back" : "front"}`, flip: false });
  }
  return out;
}

function hairCandidates(look: CharacterLook, pose: Pose, mode: HairMode): Candidate[] {
  const p = `avatar.hair.${look.style}`;
  if (mode === "hidden") return [];
  if (mode === "trim") return perDir(pose.dir, (d) => `${p}.trim.${d}`);
  const out = perDir(pose.dir, (d) => `${p}.${d}`);
  const seatedFront =
    (pose.anim === "sit" || pose.anim === "type" || pose.anim === "sitwave") &&
    !["e", "w"].includes(pose.dir);
  if (pose.anim === "walk") out.push(...perDir(pose.dir, (d) => `${p}.walk.${d}.${pose.frame}`));
  else if (!seatedFront) out.push(...perDir(pose.dir, (d) => `${p}.walk.${d}.0`));
  out.push({ key: `${p}.${pose.dir === "n" ? "back" : "front"}`, flip: false });
  return out;
}

const own = (m: SpriteManifest | undefined, key: string): SpriteFrame | null => {
  const frames = m?.frames;
  return frames && Object.hasOwn(frames, key) ? frames[key] : null;
};

/** The art frame of a walk step: four-frame art (`walk.<d>.3` exists) uses the frame, two-key art uses `floor(frame / 2)`. */
export function walkKeyFrame(m: SpriteManifest, dir: Direction, frame: number): number {
  const f = ((frame % 4) + 4) % 4;
  const four =
    own(m, `avatar.body.walk.${dir}.3`) ?? (dir === "w" ? own(m, "avatar.body.walk.e.3") : null);
  return four ? f : Math.floor(f / 2);
}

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

// Same shape as `parseUploadedItemKey` (wardrobe.ts), inlined: this file is loaded by plain Node
// (scripts/sprites/contact-sheet.mjs), so it must have type-only imports. character.test.ts checks they agree.
const UPLOADED_KEY =
  /^u-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-\d+$/;
const DIR4 = ["s", "e", "n", "w"] as const;

/** Whether an uploaded item key has a frame in the manifest (any direction of its first slot). */
function hasFrames(m: SpriteManifest, prefix: string, stand: boolean): boolean {
  return DIR4.some((d) => own(m, stand ? `${prefix}.stand.${d}` : `${prefix}.${d}`) !== null);
}

/**
 * `look` with every uploaded item whose frames are not in `manifest` (sheet loading or failed) taken off: a top or
 * pants item becomes the base layer (colour kept), a face or headwear becomes empty. The same object when nothing
 * changes; builtin keys never match, so they are untouched.
 */
export function withLoadedItems(look: CharacterLook, manifest: SpriteManifest): CharacterLook {
  const unloaded = (key: string | null | undefined, prefix: string, stand: boolean) =>
    !!key &&
    key.startsWith("u-") &&
    UPLOADED_KEY.test(key) &&
    !hasFrames(manifest, `${prefix}.${key}`, stand);
  let out = look;
  if (look.top && unloaded(look.top.item, "avatar.top", true)) {
    out = { ...out, top: { ...look.top, item: null } };
  }
  if (look.pants && unloaded(look.pants.item, "avatar.top", true)) {
    out = { ...out, pants: { ...look.pants, item: null } };
  }
  if (unloaded(look.face, "avatar.face", false)) out = { ...out, face: null };
  if (look.headwear && unloaded(look.headwear.item, "avatar.headwear", false)) {
    out = { ...out, headwear: null };
  }
  return out;
}

/**
 * The ops of a character in slot order, and the first candidate key of each requested slot that resolved to
 * nothing. A missing frame follows the fallback chain; the result never throws.
 */
export function resolveCharacter(
  wanted: CharacterLook,
  pose: Pose,
  manifest: SpriteManifest,
): { ops: CharacterOp[]; missing: string[] } {
  const look = withLoadedItems(wanted, manifest);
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
    head: [
      ...(pose.blink ? perDir(pose.dir, (d) => `avatar.head.blink.${d}`) : []),
      ...perDir(pose.dir, (d) => `avatar.head.${d}`),
    ],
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
      // A flipped layer is mirrored by its own width, so a layer wider than the head box keeps its overhang in front.
      dx = headAt.flipped || flip ? tile - headAt.x - frame.w : headAt.x;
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
