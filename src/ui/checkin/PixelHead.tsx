"use client";

import { useEffect, useRef } from "react";
import type { CharacterLook } from "@/lib/sprites/character";
import { headOpsOf, headScale } from "../portal/pixel-look-preview";
import { tintedFrame } from "../roomlayout/paint";
import type { Atlas } from "../roomlayout/loadAtlas";

const SIZE = 32;

/** The head of a member's pixel character (front view), drawn from the sprite atlas. Decorative: the name sits next to it. */
export function PixelHead({ atlas, character }: { atlas: Atlas | null; character: CharacterLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!atlas || !canvas) return;
    const preview = headOpsOf(atlas.manifest, character);
    const ctx = canvas.getContext("2d");
    if (!preview || !ctx) return;
    const scale = headScale(preview, SIZE);
    canvas.width = preview.width * scale;
    canvas.height = preview.height * scale;
    ctx.imageSmoothingEnabled = false;
    ctx.scale(scale, scale);
    for (const op of preview.ops) {
      const frame = atlas.manifest.frames[op.key];
      const src = tintedFrame(atlas, op.key, op.tint);
      if (frame && src) ctx.drawImage(src, 0, 0, frame.w, frame.h, op.x, op.y, op.w, op.h);
    }
  }, [atlas, character]);
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-tile"
      style={{ width: SIZE, height: SIZE }}
    >
      {atlas ? <canvas ref={ref} style={{ imageRendering: "pixelated" }} /> : null}
    </span>
  );
}
