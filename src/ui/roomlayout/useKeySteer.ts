"use client";

import { useEffect, useRef, type RefObject } from "react";
import { keyAction } from "@/lib/sprites/move-input";
import type { Direction } from "@/lib/sprites/types";

type StepKey = {
  key: string;
  target: unknown;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  preventDefault: () => void;
};

/** Arrow keys on the focused map frame (PRE-09): every keydown (incl. auto-repeat) steps; the controller owns cadence. */
export function createKeySteer(c: {
  onStep: (dir: Direction) => void;
  onRelease: () => void;
  isFrame: (target: unknown) => boolean;
}) {
  return {
    keydown(e: StepKey) {
      if (!c.isFrame(e.target)) return;
      const a = keyAction(e, true);
      if (a.kind !== "step") return;
      e.preventDefault();
      c.onStep(a.dir);
    },
    keyup(e: { key: string }) {
      if (e.key.startsWith("Arrow")) c.onRelease();
    },
    blur() {
      c.onRelease();
    },
  };
}

export function useKeySteer(
  frameRef: RefObject<HTMLElement | null>,
  o: { enabled: boolean; onStep: (dir: Direction) => void; onRelease: () => void },
) {
  const latest = useRef(o);
  latest.current = o;
  useEffect(() => {
    const el = frameRef.current;
    if (!o.enabled || !el) return;
    const s = createKeySteer({
      onStep: (d) => latest.current.onStep(d),
      onRelease: () => latest.current.onRelease(),
      isFrame: (t) => t === el,
    });
    el.addEventListener("keydown", s.keydown);
    el.addEventListener("keyup", s.keyup);
    el.addEventListener("blur", s.blur);
    window.addEventListener("blur", s.blur);
    return () => {
      el.removeEventListener("keydown", s.keydown);
      el.removeEventListener("keyup", s.keyup);
      el.removeEventListener("blur", s.blur);
      window.removeEventListener("blur", s.blur);
    };
  }, [o.enabled, frameRef]);
}
