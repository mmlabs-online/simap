"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { Zoom } from "@/lib/sprites/layout";
import { anchorScroll, WHEEL_STEP_MS, wheelGate, wheelZoomStep } from "@/lib/sprites/zoom";

export type WheelZoomState = {
  zoom: Zoom;
  allowed: readonly Zoom[];
  onZoom: (zoom: Zoom) => void;
  /** False while something else (a drag) owns the frame: Ctrl + wheel is still swallowed but does not step. */
  canStep?: () => boolean;
};

/** The pointer and scroll data of a wheel event the handler needs. */
export type WheelLike = {
  ctrlKey: boolean;
  metaKey: boolean;
  deltaY: number;
  clientX: number;
  clientY: number;
  preventDefault: () => void;
};

export type WheelAnchor = { target: Zoom; from: Zoom; left: number; top: number };

type Frame = {
  scrollLeft: number;
  scrollTop: number;
  clientLeft: number;
  clientTop: number;
  getBoundingClientRect: () => { left: number; top: number };
};

/**
 * The wheel listener: Ctrl/Cmd + wheel (a trackpad pinch is a wheel with ctrlKey) never zooms the page, and steps
 * one allowed 0.1 level, at most once per `WHEEL_STEP_MS`. A plain wheel is left alone.
 */
export function createWheelHandler(
  getState: () => WheelZoomState,
  getFrame: () => Frame | null,
  setAnchor: (a: WheelAnchor) => void,
  now: () => number = Date.now,
) {
  let last: number | null = null;
  return (e: WheelLike) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const s = getState();
    if (s.canStep && !s.canStep()) return;
    const next = wheelZoomStep(s.zoom, s.allowed, e.deltaY);
    if (next === null) return;
    const t = now();
    if (!wheelGate(last, t, WHEEL_STEP_MS)) return;
    last = t;
    const el = getFrame();
    if (el) {
      const rect = el.getBoundingClientRect();
      const pointer = {
        x: e.clientX - rect.left - el.clientLeft,
        y: e.clientY - rect.top - el.clientTop,
      };
      const to = anchorScroll({
        scroll: { left: el.scrollLeft, top: el.scrollTop },
        pointer,
        from: s.zoom,
        to: next,
      });
      setAnchor({ target: next, from: s.zoom, ...to });
    }
    s.onZoom(next);
  };
}

/**
 * Ctrl/Cmd + wheel zoom on a scroll frame. The listener is native and `passive: false` (React's `onWheel` is
 * passive and cannot stop the page zoom). After the zoom commits, the frame scrolls so the point under the
 * cursor stays under it.
 */
export function useWheelZoom(
  ref: RefObject<HTMLElement | null>,
  state: WheelZoomState & { enabled: boolean },
) {
  const stateRef = useRef(state);
  stateRef.current = state;
  const anchor = useRef<WheelAnchor | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!state.enabled || !el) return;
    const handler = createWheelHandler(
      () => stateRef.current,
      () => ref.current,
      (a) => {
        anchor.current = a;
      },
    );
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, [ref, state.enabled]);

  useLayoutEffect(() => {
    const a = anchor.current;
    const el = ref.current;
    if (!a) return;
    anchor.current = null;
    if (el && a.target === state.zoom) {
      el.scrollLeft = a.left;
      el.scrollTop = a.top;
    }
  }, [ref, state.zoom]);
}
