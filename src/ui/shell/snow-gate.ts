import { EFFECT_ATTR, EFFECT_ATTR_ON, EFFECT_DATASET } from "@/lib/season";
import { hasSnowLook } from "@/lib/snow";

type Root = { dataset: Record<string, string | undefined> };
type Mq = { matches: boolean };

/**
 * Snow shows only with `data-season-snow="on"`, a season that has a snow look (Tết has none until SIM-256) and no
 * reduced motion / forced colours (SHL-06, OQ-134).
 */
export function snowGateOn(root: Root, mq: Mq): boolean {
  return (
    root.dataset[EFFECT_DATASET.snowfall] === EFFECT_ATTR_ON &&
    hasSnowLook(root.dataset.season) &&
    !mq.matches
  );
}

type MqSource = {
  addEventListener(type: "change", cb: () => void): void;
  removeEventListener(type: "change", cb: () => void): void;
};
type Observer = { disconnect(): void };

export type SnowGateDeps<R> = {
  root: R;
  mq: MqSource;
  observe?: (root: R, cb: () => void) => Observer;
};

const defaultObserve = (root: unknown, cb: () => void): Observer => {
  const o = new MutationObserver(cb);
  o.observe(root as Node, {
    attributes: true,
    attributeFilter: [EFFECT_ATTR.snowfall, "data-season"],
  });
  return o;
};

/** Calls `cb` when the media query or the `<html>` attribute changes; returns the cleanup. */
export function subscribeSnowGate<R>(deps: SnowGateDeps<R>, cb: () => void): () => void {
  const observer = (deps.observe ?? defaultObserve)(deps.root, cb);
  deps.mq.addEventListener("change", cb);
  return () => {
    deps.mq.removeEventListener("change", cb);
    observer.disconnect();
  };
}
