"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import {
  EASE_MS,
  easeOrigin,
  easeOutCubic,
  easeProgress,
  easeScaleAt,
  keyPanDelta,
  panAt,
  panTarget,
  zoomEaseStart,
} from "@/lib/sprites/ease";
import { keyAction } from "@/lib/sprites/move-input";

export type EaseFrame = {
  scrollLeft: number;
  scrollTop: number;
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
};

export type EaseStage = {
  style: { transform: string; transformOrigin: string; willChange: string };
};

type PanAnim = { fromL: number; fromT: number; toL: number; toT: number; start: number };
type ZoomAnim = { s0: number; start: number; ox: number; oy: number };

/** The wheel data a pan notch needs. */
export type NotchEvent = {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  preventDefault: () => void;
};

export type KeyEvent = {
  key: string;
  target: unknown;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  preventDefault: () => void;
};

/** A wheel event that is a mouse notch (not a trackpad's fine pixel stream, which is already smooth). */
function isNotch(e: NotchEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  if (e.deltaMode !== 0) return true;
  return [e.deltaX, e.deltaY].every((d) => Number.isInteger(d)) && Math.abs(e.deltaY) >= 50;
}

/**
 * The camera ease on a scroll frame (GAME-012). Zoom: the layout is already at the new zoom, the stage is scaled
 * from the old look down to 1 on a CSS transform. Pan: key and wheel-notch inputs tween `scrollLeft/Top`.
 * Every write is a plain DOM write (no React state per frame); at rest the transform is cleared and the scroll is a
 * whole pixel.
 */
export function createCameraEase(c: {
  getFrame: () => EaseFrame | null;
  getStage: () => EaseStage | null;
  now: () => number;
  raf: (cb: () => void) => number;
  caf: (id: number) => void;
}) {
  let handle: number | null = null;
  let pan: PanAnim | null = null;
  let zoom: ZoomAnim | null = null;
  let scale = 1;

  const clearStage = () => {
    const s = c.getStage();
    if (s) {
      s.style.transform = "";
      s.style.transformOrigin = "";
      s.style.willChange = "";
    }
    zoom = null;
    scale = 1;
  };

  const tick = () => {
    handle = null;
    const t = c.now();
    const frame = c.getFrame();
    if (pan && !frame) pan = null;
    if (pan && frame) {
      const p = easeProgress(t - pan.start, EASE_MS);
      const k = easeOutCubic(p);
      frame.scrollLeft = panAt({ from: pan.fromL, to: pan.toL, k });
      frame.scrollTop = panAt({ from: pan.fromT, to: pan.toT, k });
      if (p >= 1) pan = null;
    }
    if (zoom) {
      const p = easeProgress(t - zoom.start, EASE_MS);
      scale = easeScaleAt(zoom.s0, easeOutCubic(p));
      const s = c.getStage();
      if (p >= 1) clearStage();
      else if (s) s.style.transform = `scale(${scale})`;
    }
    if (pan || zoom) handle = c.raf(tick);
  };

  const run = () => {
    if (handle !== null) c.caf(handle);
    handle = c.raf(tick);
  };

  /** Stop at once: scroll to the pan target, clear the stage transform. */
  const snap = () => {
    if (handle !== null) c.caf(handle);
    handle = null;
    const frame = c.getFrame();
    if (pan && frame) {
      frame.scrollLeft = pan.toL;
      frame.scrollTop = pan.toT;
    }
    pan = null;
    clearStage();
  };

  const startPan = (dx: number, dy: number) => {
    const frame = c.getFrame();
    if (!frame) return false;
    const toL = panTarget({
      current: pan ? pan.toL : frame.scrollLeft,
      delta: dx,
      max: frame.scrollWidth - frame.clientWidth,
    });
    const toT = panTarget({
      current: pan ? pan.toT : frame.scrollTop,
      delta: dy,
      max: frame.scrollHeight - frame.clientHeight,
    });
    if (toL === (pan ? pan.toL : frame.scrollLeft) && toT === (pan ? pan.toT : frame.scrollTop)) {
      return false;
    }
    pan = {
      fromL: frame.scrollLeft,
      fromT: frame.scrollTop,
      toL,
      toT,
      start: c.now(),
    };
    run();
    return true;
  };

  return {
    /** The zoom committed from `from` to `to`; `before`/`after` are the scroll around the commit. */
    zoom(a: {
      from: number;
      to: number;
      before: { left: number; top: number };
      after: { left: number; top: number };
    }) {
      const fromVisual = a.from * scale;
      const ratio = a.to / fromVisual;
      if (ratio === 1) return;
      zoom = {
        s0: zoomEaseStart({ fromVisual, to: a.to }),
        start: c.now(),
        ox: easeOrigin({ before: a.before.left, after: a.after.left, ratio }),
        oy: easeOrigin({ before: a.before.top, after: a.after.top, ratio }),
      };
      const s = c.getStage();
      if (s) {
        s.style.transformOrigin = `${zoom.ox}px ${zoom.oy}px`;
        s.style.transform = `scale(${zoom.s0})`;
        s.style.willChange = "transform";
      }
      scale = zoom.s0;
      run();
    },
    key(e: KeyEvent) {
      const frame = c.getFrame();
      if (!frame || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const d = keyPanDelta(e.key, { w: frame.clientWidth, h: frame.clientHeight });
      if (d && startPan(d.x, d.y)) e.preventDefault();
    },
    wheel(e: NotchEvent) {
      const frame = c.getFrame();
      if (!frame || !isNotch(e)) return;
      const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? frame.clientHeight : 1;
      if (startPan(e.deltaX * unit, e.deltaY * unit)) e.preventDefault();
    },
    snap,
  };
}

/**
 * Eases zoom changes and key/wheel-notch panning of a scroll frame. Call it after `useWheelZoom` (its layout
 * effect sets the wheel anchor first, which this reads) and `useDragPan` needs no change: the pointerdown that
 * snaps a running ease is a window capture listener, which runs before the frame's own.
 * `resetKey` changes (new room bounds, fit) skip the ease; `reduced` turns it all off.
 */
export function useCameraEase(
  frameRef: RefObject<HTMLElement | null>,
  stageRef: RefObject<HTMLElement | null>,
  o: {
    zoom: number;
    resetKey: string;
    enabled: boolean;
    reduced: boolean;
    /** The viewer can steer their character: plain arrows step, Shift + arrows pan (PRE-09). */
    steering?: boolean;
  },
) {
  const ease = useRef<ReturnType<typeof createCameraEase> | null>(null);
  ease.current ??= createCameraEase({
    getFrame: () => frameRef.current,
    getStage: () => stageRef.current,
    now: () => performance.now(),
    raf: (cb) => requestAnimationFrame(cb),
    caf: (id) => cancelAnimationFrame(id),
  });
  const prev = useRef<{ zoom: number; key: string } | null>(null);
  const scroll = useRef({ left: 0, top: 0 });
  const on = o.enabled && !o.reduced;
  const steering = useRef(false);
  steering.current = o.steering ?? false;

  useLayoutEffect(() => {
    const p = prev.current;
    prev.current = { zoom: o.zoom, key: o.resetKey };
    const frame = frameRef.current;
    if (!on || !frame || !p || p.key !== o.resetKey || p.zoom === o.zoom) return;
    ease.current?.zoom({
      from: p.zoom,
      to: o.zoom,
      before: scroll.current,
      after: { left: frame.scrollLeft, top: frame.scrollTop },
    });
    scroll.current = { left: frame.scrollLeft, top: frame.scrollTop };
  }, [on, o.zoom, o.resetKey, frameRef]);

  useEffect(() => {
    const el = frameRef.current;
    const e = ease.current;
    if (!on || !el || !e) return;
    scroll.current = { left: el.scrollLeft, top: el.scrollTop };
    const onScroll = () => {
      scroll.current = { left: el.scrollLeft, top: el.scrollTop };
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target !== el) return;
      const a = keyAction(ev, steering.current);
      if (a.kind !== "pan") return;
      e.key({
        key: ev.key,
        target: ev.target,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        preventDefault: () => ev.preventDefault(),
      });
    };
    const onWheel = (ev: WheelEvent) => e.wheel(ev);
    const onDown = (ev: PointerEvent) => {
      if (ev.target instanceof Node && el.contains(ev.target)) e.snap();
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("keydown", onKey);
    el.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerdown", onDown, true);
      e.snap();
    };
  }, [on, frameRef]);
}
