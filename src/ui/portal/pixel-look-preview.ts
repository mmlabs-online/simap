import type { AvatarView } from "@/lib/sprites/avatar";
import { fromAvatarLook, resolveCharacter, viewPose } from "@/lib/sprites/character";
import { lookFromChoice, type PixelLook } from "@/lib/sprites/pixel-look";
import type { SpriteManifest } from "@/lib/sprites/types";

export type PreviewOp = {
  key: string;
  tint: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
};

/**
 * Where each avatar layer sits in a box that just fits the character, in atlas pixels. Same frames, order and tints
 * as the room map, placed by the manifest anchors. Null when a frame is missing from the manifest.
 */
export function previewOps(
  manifest: SpriteManifest,
  look: PixelLook,
  view: AvatarView,
): { width: number; height: number; ops: PreviewOp[] } | null {
  const { ops, missing } = resolveCharacter(
    fromAvatarLook(lookFromChoice(look)),
    viewPose(view),
    manifest,
  );
  if (missing.length > 0 || ops.length === 0) return null;
  const minX = Math.min(...ops.map((o) => o.dx));
  const minY = Math.min(...ops.map((o) => o.dy));
  const maxX = Math.max(...ops.map((o) => o.dx + o.w));
  const maxY = Math.max(...ops.map((o) => o.dy + o.h));
  return {
    width: maxX - minX,
    height: maxY - minY,
    ops: ops.map((o) => ({
      key: o.key,
      tint: o.tint,
      x: o.dx - minX,
      y: o.dy - minY,
      w: o.w,
      h: o.h,
    })),
  };
}
