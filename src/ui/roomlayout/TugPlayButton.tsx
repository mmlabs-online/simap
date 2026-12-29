import { useLayoutEffect, useRef } from "react";
import type { TugButtonPlace } from "@/lib/sprites/tug-board";
import { tugMapCopy } from "../copy/tug";

/**
 * The pixel button on a free tug-of-war machine, on the near member's own screen (GAM-21). It is a button, so a press
 * never starts a walk. There is one element, which moves from machine to machine.
 */
export function TugPlayButton({ at, onPress }: { at: TugButtonPlace | null; onPress: () => void }) {
  return at ? <PlayButton at={at} onPress={onPress} /> : null;
}

/** Its own component, so that it can still see its node when it goes. */
export function PlayButton({ at, onPress }: { at: TugButtonPlace; onPress: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  // The button goes while it has the focus (the machine was taken, or out of reach): the map takes it, so that the
  // arrow keys walk.
  useLayoutEffect(
    () => () => {
      const node = ref.current;
      if (!node || node.ownerDocument.activeElement !== node) return;
      node.closest<HTMLElement>("[data-map-frame]")?.focus({ preventScroll: true });
    },
    [],
  );
  return (
    <button
      ref={ref}
      type="button"
      data-map-tug=""
      aria-haspopup="dialog"
      aria-label={tugMapCopy.playName}
      onClick={onPress}
      className={`group absolute z-30 flex min-h-control cursor-pointer items-center ${at.under ? "flex-col-reverse justify-end" : "flex-col justify-end"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary`}
      style={{ left: at.x, top: at.y, width: at.w }}
    >
      <span className="rounded-md bg-pixel-primary px-2 py-1 text-label whitespace-nowrap text-on-action shadow-pixel group-hover:bg-pixel-hover">
        {tugMapCopy.play}
      </span>
      <span
        aria-hidden="true"
        className={`size-0 border-x-4 border-x-transparent ${at.under ? "border-b-4 border-b-pixel-primary" : "border-t-4 border-t-pixel-primary"}`}
      />
    </button>
  );
}
