"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { exceedsDragThreshold, panScroll } from "@/lib/sprites/pan";

/** The pointer data of an event the pan needs. */
export type PanEvent = {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
  clientX: number;
  clientY: number;
  preventDefault: () => void;
  stopPropagation: () => void;
};

export type PanFrame = {
  scrollLeft: number;
  scrollTop: number;
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
  setPointerCapture: (id: number) => void;
  releasePointerCapture: (id: number) => void;
};

export type PanOptions = {
  /** Whether this press may start a pan; default: the primary button. */
  shouldStart?: (e: PanEvent) => boolean;
  /** Start at once and own the press (no click to protect; the press never reaches the frame's children). */
  immediate?: boolean;
};

/**
 * The mouse drag-pan logic on a scroll frame. A press records the origin; the pan starts once the pointer moved
 * past the click threshold (or at once when `immediate`), captures the pointer and scrolls the frame. A pan that
 * started swallows the click that follows it. Mouse only: touch keeps native scrolling.
 */
export function createDragPan(c: {
  getFrame: () => PanFrame | null;
  getOptions: () => PanOptions;
  setPanning: (on: boolean) => void;
  /** Swallow the next click on the frame (the one a drag ends with). */
  swallowClick: () => void;
}) {
  let press: {
    id: number;
    origin: { x: number; y: number };
    start: { left: number; top: number };
    active: boolean;
  } | null = null;

  const begin = (frame: PanFrame) => {
    if (!press) return;
    press.active = true;
    frame.setPointerCapture(press.id);
    c.setPanning(true);
  };

  const end = () => {
    if (!press) return;
    const { id, active } = press;
    press = null;
    if (!active) return;
    c.getFrame()?.releasePointerCapture(id);
    c.setPanning(false);
    c.swallowClick();
  };

  return {
    down(e: PanEvent) {
      const frame = c.getFrame();
      if (!frame || press) return;
      if (e.pointerType !== "mouse" || !e.isPrimary) return;
      const o = c.getOptions();
      if (!(o.shouldStart ? o.shouldStart(e) : e.button === 0)) return;
      press = {
        id: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        start: { left: frame.scrollLeft, top: frame.scrollTop },
        active: false,
      };
      if (o.immediate) {
        e.preventDefault();
        e.stopPropagation();
        begin(frame);
      }
    },
    move(e: PanEvent) {
      const frame = c.getFrame();
      if (!frame || !press || e.pointerId !== press.id) return;
      const pointer = { x: e.clientX, y: e.clientY };
      if (!press.active) {
        if (!exceedsDragThreshold(press.origin, pointer)) return;
        begin(frame);
      }
      e.preventDefault();
      const to = panScroll({
        start: press.start,
        origin: press.origin,
        pointer,
        max: {
          left: frame.scrollWidth - frame.clientWidth,
          top: frame.scrollHeight - frame.clientHeight,
        },
      });
      frame.scrollLeft = to.left;
      frame.scrollTop = to.top;
    },
    up(e: { pointerId: number }) {
      if (press && e.pointerId === press.id) end();
    },
    /** Pointer cancel, lost capture and window blur. */
    cancel() {
      end();
    },
    get active() {
      return press?.active ?? false;
    },
  };
}

/** Drag-pan on `ref`'s frame with the mouse; returns whether a pan is running (for the cursor and `canStep`). */
export function useDragPan(
  ref: RefObject<HTMLElement | null>,
  options: PanOptions & { enabled: boolean },
) {
  const [panning, setPanning] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const panningRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!options.enabled || !el) return;
    let block: ((e: Event) => void) | null = null;
    const unblock = () => {
      if (block) el.removeEventListener("click", block, true);
      block = null;
    };
    const pan = createDragPan({
      getFrame: () => ref.current,
      getOptions: () => optionsRef.current,
      setPanning: (on) => {
        panningRef.current = on;
        setPanning(on);
      },
      swallowClick: () => {
        unblock();
        const b = (e: Event) => {
          e.stopPropagation();
          e.preventDefault();
          unblock();
        };
        block = b;
        el.addEventListener("click", b, true);
        // A drag that ends off the frame produces no click: leave no stale blocker.
        setTimeout(() => {
          if (block === b) unblock();
        }, 0);
      },
    });
    const down = (e: PointerEvent) => pan.down(e);
    const move = (e: PointerEvent) => pan.move(e);
    const up = (e: PointerEvent) => pan.up(e);
    const cancel = () => pan.cancel();
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("lostpointercapture", cancel);
    window.addEventListener("blur", cancel);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("lostpointercapture", cancel);
      window.removeEventListener("blur", cancel);
      unblock();
      pan.cancel();
    };
  }, [ref, options.enabled]);

  return { panning, isPanning: () => panningRef.current };
}

const OWN_SPACE = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON"]);

/** True when a Space keypress on `t` belongs to the target itself (typing, activating a button). */
export function spaceBelongsTo(t: { tagName?: string; isContentEditable?: boolean } | null) {
  return !!t && (OWN_SPACE.has(t.tagName ?? "") || t.isContentEditable === true);
}

/**
 * The key handlers of the editor's Space-to-pan: the held state is set by Space keydown (not a repeat, not on a
 * field or button) and cleared by keyup or blur. Space on the frame or the page body is kept from scrolling.
 */
export function createSpaceTracker(
  set: (held: boolean) => void,
  isFrameOrBody: (t: unknown) => boolean,
) {
  return {
    keydown(e: { key: string; repeat: boolean; target: unknown; preventDefault: () => void }) {
      if (e.key !== " ") return;
      if (spaceBelongsTo(e.target as { tagName?: string })) return;
      if (isFrameOrBody(e.target)) e.preventDefault();
      if (!e.repeat) set(true);
    },
    keyup(e: { key: string }) {
      if (e.key === " ") set(false);
    },
    blur() {
      set(false);
    },
  };
}

/** Whether Space is held (see `createSpaceTracker`); `frame` is the pan frame. */
export function useSpaceHeld(frame: RefObject<HTMLElement | null>, enabled: boolean) {
  const [held, setHeld] = useState(false);
  const ref = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    const set = (v: boolean) => {
      ref.current = v;
      setHeld(v);
    };
    const t = createSpaceTracker(set, (x) => x === frame.current || x === document.body);
    window.addEventListener("keydown", t.keydown);
    window.addEventListener("keyup", t.keyup);
    window.addEventListener("blur", t.blur);
    return () => {
      window.removeEventListener("keydown", t.keydown);
      window.removeEventListener("keyup", t.keyup);
      window.removeEventListener("blur", t.blur);
      set(false);
    };
  }, [frame, enabled]);
  return { held, isHeld: () => ref.current };
}
