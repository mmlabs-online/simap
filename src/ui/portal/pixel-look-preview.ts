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
} from "@/lib/sprites/character";
import { lookFromChoice, type PixelLook } from "@/lib/sprites/pixel-look";
import type { SpriteManifest } from "@/lib/sprites/types";

export type PreviewOp = {
  key: string;
  slot: Slot;
  tint: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Boxed = { width: number; height: number; ops: PreviewOp[] };

/** The ops placed in a box that just fits them, so the minimum offset is 0. Null when there are none. */
function boxOf(ops: readonly CharacterOp[]): Boxed | null {
  if (ops.length === 0) return null;
  const minX = Math.min(...ops.map((o) => o.dx));
  const minY = Math.min(...ops.map((o) => o.dy));
  const maxX = Math.max(...ops.map((o) => o.dx + o.w));
  const maxY = Math.max(...ops.map((o) => o.dy + o.h));
  return {
    width: maxX - minX,
    height: maxY - minY,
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
  return missing.length > 0 ? null : boxOf(ops);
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
  return boxOf(ops.filter((o) => HEAD_SLOTS.includes(o.slot)));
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
