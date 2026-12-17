import type { AvatarView } from "@/lib/sprites/avatar";
import {
  fromAvatarLook,
  resolveCharacter,
  viewPose,
  type Anim,
  type CharacterLook,
  type CharacterOp,
  type Pose,
  type Slot,
  walkKeyFrame,
} from "@/lib/sprites/character";
import { lookFromChoice, type PixelLook } from "@/lib/sprites/pixel-look";
import type { SpriteManifest } from "@/lib/sprites/types";

export type PreviewOp = {
  key: string;
  slot: Slot | "pet";
  tint: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Boxed = { width: number; height: number; ops: PreviewOp[] };

/** The extent a set of boxed ops is placed in: the min corner and the size, in atlas pixels. */
export type BoxFrame = { minX: number; minY: number; width: number; height: number };

/**
 * The ops placed in a box. Without `frame` the box just fits them (minimum offset 0); with `frame` the offsets are
 * relative to its corner and it keeps its size. Null when there are no ops.
 */
export function boxOps(ops: readonly CharacterOp[], frame?: BoxFrame): Boxed | null {
  if (ops.length === 0) return null;
  const minX = frame?.minX ?? Math.min(...ops.map((o) => o.dx));
  const minY = frame?.minY ?? Math.min(...ops.map((o) => o.dy));
  const maxX = Math.max(...ops.map((o) => o.dx + o.w));
  const maxY = Math.max(...ops.map((o) => o.dy + o.h));
  return {
    width: frame?.width ?? maxX - minX,
    height: frame?.height ?? maxY - minY,
    ops: ops.map((o) => ({
      key: o.key,
      slot: o.slot,
      tint: o.tint,
      x: o.dx - minX,
      y: o.dy - minY,
      w: o.w,
      h: o.h,
    })),
  };
}

/**
 * Where each avatar layer sits in a box that just fits the character, in atlas pixels. Same frames, order and tints
 * as the room map, placed by the manifest anchors. Null when a frame is missing from the manifest.
 */
export function previewOps(
  manifest: SpriteManifest,
  look: PixelLook,
  view: AvatarView,
): Boxed | null {
  return previewOpsOfLook(manifest, fromAvatarLook(lookFromChoice(look)), view);
}

/** `previewOps` for a character look (any hex tints, a style id). Null when a requested layer has no frame. */
export function previewOpsOfLook(
  manifest: SpriteManifest,
  look: CharacterLook,
  view: AvatarView,
): Boxed | null {
  return previewOpsOfPose(manifest, look, viewPose(view));
}

/** Directions of the picker preview; `w` is the mirrored `e` and is not shown (POR-06). */
export const PREVIEW_DIRS = ["s", "e", "n"] as const;
export type PreviewDir = (typeof PREVIEW_DIRS)[number];
export type PreviewAnim = Extract<Anim, "stand" | "walk" | "sit" | "type">;
/** Poses of the picker preview, in column order, each with its still frame (walk 0, type 1). */
export const PREVIEW_POSES: readonly { anim: PreviewAnim; frame: number }[] = [
  { anim: "stand", frame: 0 },
  { anim: "walk", frame: 0 },
  { anim: "sit", frame: 0 },
  { anim: "type", frame: 1 },
];
export type PoseCell = { dir: PreviewDir; anim: PreviewAnim };

/** The still pose of one cell of the preview grid. */
export const poseOfCell = (c: PoseCell): Pose => ({
  anim: c.anim,
  dir: c.dir,
  frame: PREVIEW_POSES.find((p) => p.anim === c.anim)?.frame ?? 0,
});

/** The boxed ops of a character in one pose. Null when a requested layer has no frame. */
export function previewOpsOfPose(
  manifest: SpriteManifest,
  look: CharacterLook,
  pose: Pose,
): Boxed | null {
  const { ops, missing } = resolveCharacter(look, pose, manifest);
  return missing.length > 0 ? null : boxOps(ops);
}

/** Like `previewOpsOfPose`; when the art has no pants layer, the look is drawn without pants and `pantsDrawn` is false. */
export function posePreview(
  manifest: SpriteManifest,
  look: CharacterLook,
  pose: Pose,
): { box: Boxed; pantsDrawn: boolean } | null {
  const full = previewOpsOfPose(manifest, look, pose);
  if (full) return { box: full, pantsDrawn: look.pants !== null };
  if (!look.pants) return null;
  const box = previewOpsOfPose(manifest, { ...look, pants: null }, pose);
  return box ? { box, pantsDrawn: false } : null;
}

const HEAD_SLOTS: readonly Slot[] = ["head", "face", "hair", "headwear"];

/**
 * Only the head group (head, face, hair, headwear) of a character look in the front seated pose, in a box that just
 * fits it. Never the blink frame, so it is static. Null when a frame is missing or the group has no ops.
 */
export function headOpsOf(manifest: SpriteManifest, look: CharacterLook): Boxed | null {
  // Only head slots are kept; the atlas has no pants frames, so a look with pants must not count them as missing.
  const { ops, missing } = resolveCharacter(
    { ...look, top: null, pants: null },
    viewPose("front"),
    manifest,
  );
  if (missing.length > 0) return null;
  return boxOps(ops.filter((o) => HEAD_SLOTS.includes(o.slot)));
}

/** The head group of a member's look, for the small round avatars (chat, Online cards). */
export function headOps(manifest: SpriteManifest, look: PixelLook): Boxed | null {
  return headOpsOf(manifest, fromAvatarLook(lookFromChoice(look)));
}

/**
 * Integer scale for a head box in a round avatar of `size` px: 2 when the width fits at 2x, else 1. Only the width
 * counts; the round box crops extra height evenly top and bottom.
 */
export function headScale(box: { width: number }, size: number): 1 | 2 {
  return box.width * 2 <= size ? 2 : 1;
}

/** Rows of the worn-item grid: s, e, n and w (a missing `w` cell shows the mirrored `e`, as the renderer does). */
export const WORN_DIRS = ["s", "e", "n", "w"] as const;
export type WornDir = (typeof WORN_DIRS)[number];
/** Columns of the worn-item grid, as in the wardrobe template: stand, walk 0 to 3, sit, type (frame 1). */
export const WORN_POSES: readonly { id: string; anim: PreviewAnim; frame: number }[] = [
  { id: "stand", anim: "stand", frame: 0 },
  { id: "walk0", anim: "walk", frame: 0 },
  { id: "walk1", anim: "walk", frame: 1 },
  { id: "walk2", anim: "walk", frame: 2 },
  { id: "walk3", anim: "walk", frame: 3 },
  { id: "sit", anim: "sit", frame: 0 },
  { id: "type", anim: "type", frame: 1 },
];
export type WornCell = { dir: WornDir; pose: number; box: Boxed | null };

/**
 * Every pose and direction of the worn-item grid, row by row (`WORN_DIRS` x `WORN_POSES`). All cells share one origin
 * and size so the character does not jump between poses. A cell with a missing frame has a null box. Null when no
 * cell could be drawn.
 */
export function wornGrid(
  manifest: SpriteManifest,
  look: CharacterLook,
): { width: number; height: number; cells: WornCell[] } | null {
  const resolved = WORN_DIRS.flatMap((dir) =>
    WORN_POSES.map((p, pose) => {
      const frame = p.anim === "walk" ? walkKeyFrame(manifest, dir, p.frame) : p.frame;
      const at: Pose = { anim: p.anim, dir, frame };
      let r = resolveCharacter(look, at, manifest);
      if (r.missing.length > 0 && look.pants) {
        r = resolveCharacter({ ...look, pants: null }, at, manifest);
      }
      return { dir, pose, ops: r.missing.length > 0 ? null : r.ops };
    }),
  );
  const all = resolved.flatMap((c) => c.ops ?? []);
  if (all.length === 0) return null;
  const minX = Math.min(...all.map((o) => o.dx));
  const minY = Math.min(...all.map((o) => o.dy));
  const width = Math.max(...all.map((o) => o.dx + o.w)) - minX;
  const height = Math.max(...all.map((o) => o.dy + o.h)) - minY;
  const frame = { minX, minY, width, height };
  return {
    width,
    height,
    cells: resolved.map((c) => ({
      dir: c.dir,
      pose: c.pose,
      box: c.ops ? boxOps(c.ops, frame) : null,
    })),
  };
}

/** The pet frame key for a preview cell: stand and walk are the two `walk` poses, sit is `sit`, type is the napping `sleep`. */
export function petFrameKey(prefix: string, cell: { anim: PreviewAnim; dir: PreviewDir }): string {
  switch (cell.anim) {
    case "stand":
      return `${prefix}.walk.${cell.dir}.0`;
    case "walk":
      return `${prefix}.walk.${cell.dir}.1`;
    case "sit":
      return `${prefix}.sit.${cell.dir}`;
    case "type":
      return `${prefix}.sleep`;
  }
}

/** A pet in one preview cell, in a box that just fits its frame. Null when the frame is missing from the manifest. */
export function petOps(
  manifest: SpriteManifest,
  prefix: string,
  cell: { anim: PreviewAnim; dir: PreviewDir },
): Boxed | null {
  const key = petFrameKey(prefix, cell);
  const frame = manifest.frames[key];
  if (!frame) return null;
  return {
    width: frame.w,
    height: frame.h,
    ops: [{ key, slot: "pet", tint: null, x: 0, y: 0, w: frame.w, h: frame.h }],
  };
}

/** The pet to the right of the character, bottom-aligned; the character box itself when there is no pet. */
export function besidePet(character: Boxed, pet: Boxed | null, gap = 2): Boxed {
  if (!pet) return character;
  const height = Math.max(character.height, pet.height);
  const at = (b: Boxed, x: number) =>
    b.ops.map((o) => ({ ...o, x: o.x + x, y: o.y + height - b.height }));
  return {
    width: character.width + gap + pet.width,
    height,
    ops: [...at(character, 0), ...at(pet, character.width + gap)],
  };
}

/** The dialog pet grid (GAME-043): rows are the facings, columns the walk frames, then sit and sleep. */
export const PET_GRID_DIRS = ["s", "e", "n"] as const;
export const PET_GRID_POSES = [
  { id: "walk0", suffix: (d: string) => `walk.${d}.0` },
  { id: "walk1", suffix: (d: string) => `walk.${d}.1` },
  { id: "walk2", suffix: (d: string) => `walk.${d}.2` },
  { id: "walk3", suffix: (d: string) => `walk.${d}.3` },
  { id: "sit", suffix: (d: string) => `sit.${d}` },
  { id: "sleep", suffix: (d: string) => (d === "s" ? "sleep" : null) },
] as const;
export type PetGridCell = { dir: (typeof PET_GRID_DIRS)[number]; pose: string; box: Boxed | null };
export type PetSheetGrid = { width: number; height: number; cells: PetGridCell[] };

/**
 * The frames of an uploaded pet sheet, row by row (`PET_GRID_DIRS` x `PET_GRID_POSES`). Sleep has one frame and shows only
 * in the first row. Every box has the one shared size, frames bottom-aligned. Null when no frame exists in the manifest.
 */
export function petSheetGrid(manifest: SpriteManifest, prefix: string): PetSheetGrid | null {
  const found = PET_GRID_DIRS.flatMap((dir) =>
    PET_GRID_POSES.map((p) => {
      const suffix = p.suffix(dir);
      const key = suffix === null ? null : `${prefix}.${suffix}`;
      return { dir, pose: p.id, key, frame: key ? manifest.frames[key] : undefined };
    }),
  );
  const present = found.filter((f) => f.frame);
  if (present.length === 0) return null;
  const width = Math.max(...present.map((f) => f.frame!.w));
  const height = Math.max(...present.map((f) => f.frame!.h));
  return {
    width,
    height,
    cells: found.map(({ dir, pose, key, frame }) => ({
      dir,
      pose,
      box:
        key && frame
          ? {
              width,
              height,
              ops: [
                {
                  key,
                  slot: "pet",
                  tint: null,
                  x: (width - frame.w) >> 1,
                  y: height - frame.h,
                  w: frame.w,
                  h: frame.h,
                },
              ],
            }
          : null,
    })),
  };
}
