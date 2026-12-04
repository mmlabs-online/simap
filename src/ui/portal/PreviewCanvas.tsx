"use client";

import { useEffect, useRef } from "react";
import type { Atlas } from "../roomlayout/loadAtlas";
import { tintedFrame } from "../roomlayout/paint";
import type { Boxed } from "./pixel-look-preview";

export type PreviewCanvasProps = {
  atlas: Atlas | null;
  /** The placed layers, or null while there is nothing to draw (a grey placeholder shows). */
  box: Boxed | null;
  scale: 1 | 2 | 4;
  label: string;
  /** Hide the canvas from assistive tech (the surrounding control already has a name). */
  decorative?: boolean;
};

/** Draws boxed character layers from the atlas at an integer scale, as the room map does. */
export function PreviewCanvas({ atlas, box, scale, label, decorative }: PreviewCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !atlas || !box) return;
    ctx.clearRect(0, 0, box.width * scale, box.height * scale);
    ctx.imageSmoothingEnabled = false;
    for (const op of box.ops) {
      const frame = tintedFrame(atlas, op.key, op.tint);
      if (frame) ctx.drawImage(frame, op.x * scale, op.y * scale, op.w * scale, op.h * scale);
    }
  }, [atlas, box, scale]);

  if (!atlas || !box) {
    return (
      <span
        aria-busy={atlas ? undefined : true}
        className="inline-block rounded bg-divider"
        style={{ width: 32 * scale, height: 32 * scale }}
      />
    );
  }
  const width = box.width * scale;
  const height = box.height * scale;
  return (
    <canvas
      ref={ref}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      width={width}
      height={height}
      style={{ width, height, imageRendering: "pixelated" }}
    />
  );
}
