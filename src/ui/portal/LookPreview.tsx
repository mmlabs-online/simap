"use client";

import { useMemo } from "react";
import type { AvatarView } from "@/lib/sprites/avatar";
import type { CharacterLook } from "@/lib/sprites/character";
import { viewPose } from "@/lib/sprites/character";
import type { Atlas } from "../roomlayout/loadAtlas";
import { PreviewCanvas } from "./PreviewCanvas";
import { posePreview } from "./pixel-look-preview";

export type LookPreviewProps = {
  atlas: Atlas | null;
  character: CharacterLook;
  view: AvatarView;
  scale: 1 | 2 | 4;
  /** Hide the canvas from assistive tech (the surrounding control already has a name). */
  decorative?: boolean;
  label: string;
};

/** One preview of the character, drawn from the same atlas frames and tints as the room map. */
export function LookPreview({
  atlas,
  character,
  view,
  scale,
  label,
  decorative,
}: LookPreviewProps) {
  const box = useMemo(
    () => (atlas ? (posePreview(atlas.manifest, character, viewPose(view))?.box ?? null) : null),
    [atlas, character, view],
  );
  return (
    <PreviewCanvas atlas={atlas} box={box} scale={scale} label={label} decorative={decorative} />
  );
}
