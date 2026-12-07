"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { SNOW_OFF_QUERY, snowLook, type SnowLook } from "@/lib/snow";
import { createSnowLoop } from "./snow-loop";
import { snowGateOn, subscribeSnowGate } from "./snow-gate";

let mql: MediaQueryList | undefined;
const getMql = () => (mql ??= window.matchMedia(SNOW_OFF_QUERY));
const subscribe = (cb: () => void) =>
  subscribeSnowGate({ root: document.documentElement, mq: getMql() }, cb);
const getSnapshot = () => snowGateOn(document.documentElement, getMql());

const sprites = new Map<string, HTMLImageElement>();
/** The look's flake image, loaded once per URL; null until it has decoded (or when it fails to load). */
function flakeSprite(look: SnowLook): HTMLImageElement | null {
  if (!look.sprite) return null;
  let img = sprites.get(look.sprite);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.src = look.sprite;
    sprites.set(look.sprite, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Decorative snow layer: no text, never focusable, never takes input; z-25 is SNOW_Z (drift test). */
export function SnowCanvasView({ ref }: { ref?: React.Ref<HTMLCanvasElement> }) {
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-slot="season-snow"
      className="pointer-events-none fixed inset-0 z-[25] block h-full w-full print:hidden"
    />
  );
}

/** SHL-06 Snowfall: one canvas over the viewport while `<html data-season-snow>` is on (SIM-142). */
export function SeasonEffects() {
  const on = useSyncExternalStore(subscribe, getSnapshot, () => false);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!on || !canvas || !ctx) return;
    const root = document.documentElement;
    const loop = createSnowLoop({
      canvas,
      ctx,
      raf: (cb) => requestAnimationFrame(cb),
      caf: (id) => cancelAnimationFrame(id),
      rng: Math.random,
      look: () => snowLook(root.dataset.season, root.dataset.theme),
      sprite: flakeSprite,
    });
    const onVisible = () => loop.setVisible(!document.hidden);
    const onResize = () => loop.resize(innerWidth, innerHeight);
    loop.start(innerWidth, innerHeight, !document.hidden);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("resize", onResize);
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("resize", onResize);
    };
  }, [on]);

  return on ? <SnowCanvasView ref={ref} /> : null;
}
