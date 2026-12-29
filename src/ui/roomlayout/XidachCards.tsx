"use client";

import { useEffect, useRef, useState } from "react";
import { masksFor, type Occluder } from "@/lib/sprites/depth";
import type { Zoom } from "@/lib/sprites/layout";
import type { Rect } from "@/lib/sprites/placement";
import { screenRect } from "@/lib/sprites/zoom";
import type { XidachScene } from "@/lib/xidach/scene";
import { paintTable, tablePlaces, XIDACH_ART, XIDACH_LARGE_ART } from "@/lib/xidach/table-art";
import { xidachMapCopy } from "../copy/xidach";
import { eraseMask } from "./paint";
import type { Atlas } from "./loadAtlas";

/** `devicePixelRatio`, followed through one media query: a window moved to another screen paints sharp again. */
function usePixelRatio(): number {
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    let query: MediaQueryList | null = null;
    const read = () => {
      query?.removeEventListener("change", read);
      const now = window.devicePixelRatio || 1;
      query = window.matchMedia?.(`(resolution: ${now}dppx)`) ?? null;
      query?.addEventListener("change", read);
      setRatio(now);
    };
    read();
    return () => query?.removeEventListener("change", read);
  }, []);
  return ratio;
}

/**
 * The cards of the round on their own canvas over the table, at device resolution (vector art, not pixel art), and
 * under the walking characters. Only as large as the table's sprite box, and painted only when something on it changes.
 */
export function XidachCards({
  scene,
  table,
  line,
  large,
  bounds,
  zoom,
  atlas,
  occluders,
  images,
  imagesVersion,
}: {
  scene: XidachScene;
  /** Where the cards lie: the `area` of `cardTable`, room px. */
  table: Rect;
  /** The 7 x 5 set: its own places and art box. */
  large?: boolean;
  /** The depth line of the table's sprite, room px: only what stands in front of it covers cards. */
  line: number;
  bounds: Rect;
  zoom: Zoom;
  atlas: Atlas;
  /** The draw list's: furniture and seated characters in front of the table are not covered by cards. */
  occluders: readonly Occluder[];
  images?: (src: string, version: number) => CanvasImageSource | null;
  imagesVersion?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ratio = usePixelRatio();
  const sprite = large ? XIDACH_LARGE_ART : XIDACH_ART;
  const art = { ...sprite, x: table.x + sprite.x, y: table.y + sprite.y };
  const box = screenRect(art, bounds, zoom);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const unit = canvas.width / art.w;
    ctx.setTransform(unit, 0, 0, unit, -sprite.x * unit, -sprite.y * unit);
    paintTable(ctx, tablePlaces(scene, large), {
      detail: zoom >= 1,
      bankerMark: xidachMapCopy.bankerMark,
    });
    const mask = masksFor(occluders, line, art);
    if (mask.length === 0) return;
    // In the coordinates of the whole map, so the edges fall where the room canvas has them.
    ctx.setTransform(ratio, 0, 0, ratio, -box.left * ratio, -box.top * ratio);
    ctx.imageSmoothingEnabled = false;
    eraseMask(
      ctx,
      atlas,
      mask,
      bounds,
      zoom,
      () => document.createElement("canvas"),
      images ?? (() => null),
    );
    // `scene` is one object while nothing shown changes; the boxes are read with the values listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    scene,
    table.x,
    table.y,
    line,
    large,
    bounds,
    zoom,
    ratio,
    occluders,
    atlas,
    images,
    imagesVersion,
  ]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-map-xidach-cards=""
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    />
  );
}
