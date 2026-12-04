"use client";

import { useMemo } from "react";
import type { AvatarView } from "@/lib/sprites/avatar";
import type { PixelLook } from "@/lib/sprites/pixel-look";
import type { Atlas } from "../roomlayout/loadAtlas";
import { PreviewCanvas } from "./PreviewCanvas";
import { previewOps } from "./pixel-look-preview";

export type LookPreviewProps = {
  atlas: Atlas | null;
  look: PixelLook;
  view: AvatarView;
  scale: 1 | 2 | 4;
  /** Hide the canvas from assistive tech (the surrounding control already has a name). */
  decorative?: boolean;
  label: string;
};

/** One preview of the character, drawn from the same atlas frames and tints as the room map. */
export function LookPreview({ atlas, look, view, scale, label, decorative }: LookPreviewProps) {
  const box = useMemo(
    () => (atlas ? previewOps(atlas.manifest, look, view) : null),
    [atlas, look, view],
  );
  return (
    <PreviewCanvas atlas={atlas} box={box} scale={scale} label={label} decorative={decorative} />
  );
}
