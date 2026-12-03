"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  IDLE_TICK_MS,
  idleFrameKey,
  idlePainters,
  idleTicking,
  walksDone,
} from "@/lib/sprites/idle";
import { ambientFrameKey, ambientPainters, ambientTicking } from "@/lib/sprites/ambient";
import type { AmbientItem, IdleSeat, Rect } from "@/lib/sprites/placement";
import { canvasSize } from "@/lib/sprites/zoom";
import { walkerOps, walkFrame, type ActiveWalk } from "@/lib/sprites/walk";
import type { Atlas } from "./loadAtlas";
import { paintWalkers } from "./paint";

type Props = {
  atlas: Atlas;
  walks: readonly ActiveWalk[];
  /** Present characters that type and blink (VIS-02). */
  idle: readonly IdleSeat[];
  /** Steam and screen pulses (GAME-009), at most 8 repaints a second. */
  ambient: readonly AmbientItem[];
  bounds: Rect;
  zoom: number;
  /** Called once every walk has reached its end (or the layer cannot paint). */
  onDone: () => void;
  /** Called when the layer cannot paint the idle characters. */
  onIdleFail: () => void;
  /** Called when the layer cannot paint the ambient frames. */
  onAmbientFail: () => void;
};

const subscribeVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};

/**
 * The walking, typing and blinking characters (PRE-07, VIS-02): a second canvas over the room. It repaints per frame
 * while a walk runs, and otherwise only when a present character changes its type or blink frame. The tab hidden stops it.
 */
export function WalkLayer({
  atlas,
  walks,
  idle,
  ambient,
  bounds,
  zoom,
  onDone,
  onIdleFail,
  onAmbientFail,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef({
    atlas,
    walks,
    idle,
    ambient,
    bounds,
    zoom,
    onDone,
    onIdleFail,
    onAmbientFail,
  });
  latest.current = { atlas, walks, idle, ambient, bounds, zoom, onDone, onIdleFail, onAmbientFail };

  const lastKey = useRef("");

  /** One key for everything that changes frame on a timer: idle seats and ambient items. */
  const timerKey = (cur: typeof latest.current, now: number) =>
    `${idleFrameKey(cur.idle, now)}|${ambientFrameKey(cur.ambient, now)}`;

  const draw = () => {
    const canvas = ref.current;
    const cur = latest.current;
    if (!canvas) return false;
    const now = performance.now();
    const frames = cur.walks.map((w) => ({ w, f: walkFrame(w, now) }));
    lastKey.current = timerKey(cur, now);
    const ok = paintWalkers(canvas, cur.atlas, cur.bounds, cur.zoom, [
      ...idlePainters(cur.idle, now, cur.atlas.manifest),
      // After idle: an idle seat's desk mask would erase a pulse on that desk's monitor.
      ...ambientPainters(cur.ambient, now, cur.atlas.manifest),
      ...frames.map(({ w, f }) => ({
        ops: walkerOps(cur.atlas.manifest, w.who, f.pose, f.x, f.y, f.bob),
        alpha: f.alpha,
      })),
    ]);
    if (!ok) {
      if (cur.idle.length > 0) cur.onIdleFail();
      if (cur.ambient.length > 0) cur.onAmbientFail();
      if (cur.walks.length > 0) cur.onDone();
      return false;
    }
    if (walksDone(frames.map(({ f }) => f))) {
      cur.onDone();
      return false;
    }
    return cur.walks.length > 0;
  };

  // The first frame is painted before the browser paints, so the walker is there the moment the seat is hidden.
  useLayoutEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walks, idle, ambient, bounds, zoom]);

  const walking = walks.length > 0;
  useEffect(() => {
    if (!walking) return;
    let id = 0;
    const loop = () => {
      if (draw()) id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walking]);

  const hidden = useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  );
  const ticking =
    idleTicking({ seats: idle.length, hidden }) ||
    ambientTicking({ items: ambient.length, hidden });
  useEffect(() => {
    if (!ticking) return;
    draw();
    // While a walk runs the rAF loop repaints at up to 60 fps (PRE-07) and the ambient frames ride along; otherwise
    // paint only when a frame changed. Ambient frames change on a 125 ms grid: at most 8 repaints a second from them.
    const id = setInterval(() => {
      const cur = latest.current;
      if (cur.walks.length === 0 && timerKey(cur, performance.now()) !== lastKey.current) {
        draw();
      }
    }, IDLE_TICK_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticking]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0"
      style={{
        width: canvasSize(bounds, zoom).w,
        height: canvasSize(bounds, zoom).h,
        imageRendering: "pixelated",
      }}
    />
  );
}
