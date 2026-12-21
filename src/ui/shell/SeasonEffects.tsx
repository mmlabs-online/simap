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
/** An image loaded once per URL; null until it has decoded (or when it fails to load). */
function loadSprite(url: string): HTMLImageElement | null {
  let img = sprites.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.src = url;
    sprites.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
/** The look's flake image, or null until it has decoded. */
const flakeSprite = (look: SnowLook) => (look.sprite ? loadSprite(look.sprite) : null);
/** A blossom look's three images, or null until every one has decoded. */
function blossomSprites(look: SnowLook): HTMLImageElement[] | null {
  if (!look.blossom) return null;
  const imgs = look.blossom.sprites.map(loadSprite);
  return imgs.every((i) => i !== null) ? imgs : null;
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
      sprites: blossomSprites,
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
