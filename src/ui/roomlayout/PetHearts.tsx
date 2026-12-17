"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createHearts, heartSpecs, type Bursts } from "@/lib/sprites/pet-hearts";
import { mergePetBoxes, type ScreenBox } from "@/lib/sprites/pet-hit";
import { petsCopy } from "../copy/pets";

/**
 * What the per-frame callback writes into: the buttons by seat id, the boxes of the pets the static canvas draws
 * (`statics`, set on render), the ones `WalkLayer` reports (`live`) and the merged boxes last applied.
 */
export type PetStore = {
  els: Map<string, HTMLElement>;
  statics: ReadonlyMap<string, ScreenBox>;
  live: ReadonlyMap<string, ScreenBox>;
  boxes: Map<string, ScreenBox>;
};

export const newPetStore = (): PetStore => ({
  els: new Map(),
  statics: new Map(),
  live: new Map(),
  boxes: new Map(),
});

/** Writes the boxes straight to the buttons (no React state per frame); a button with no box is hidden and not focusable. */
export function applyPetBoxes(store: PetStore) {
  const boxes = mergePetBoxes(store.statics, store.live);
  store.boxes = boxes;
  for (const [id, el] of store.els) {
    const b = boxes.get(id);
    el.classList.toggle("invisible", !b);
    if (!b) continue;
    // Skip the write only when the element itself already shows this box.
    const s = el.style;
    if (
      s.left === `${b.left}px` &&
      s.top === `${b.top}px` &&
      s.width === `${b.width}px` &&
      s.height === `${b.height}px`
    )
      continue;
    s.left = `${b.left}px`;
    s.top = `${b.top}px`;
    s.width = `${b.width}px`;
    s.height = `${b.height}px`;
  }
}

/** A 5x5 pixel heart, drawn in code. */
function Heart() {
  return (
    <svg width="10" height="10" viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 0h1v1h1V0h1v1h1v2H4v1H3v1H2V4H1V3H0V1h1z" fill="currentColor" />
    </svg>
  );
}

/**
 * A button over every pet of the check-in map (GAME-042): a click, tap, Enter or Space shows hearts above it for
 * `HEART_MS`. Local only: nothing is sent or stored (D78). The canvas stays inert; these buttons are the targets, and
 * the stage's click-to-walk ignores clicks inside a button. Render before the seat buttons so a seat wins on overlap.
 */
export function PetHearts({
  seats,
  store,
  reduced,
}: {
  seats: readonly { id: string; name: string }[];
  store: PetStore;
  reduced: boolean;
}) {
  const [bursts, setBursts] = useState<Bursts>(new Map());
  const [said, setSaid] = useState("");
  const hearts = useRef<ReturnType<typeof createHearts> | null>(null);
  hearts.current ??= createHearts(
    {
      now: () => Date.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (t) => window.clearTimeout(t),
    },
    setBursts,
  );

  useLayoutEffect(() => {
    applyPetBoxes(store);
  });
  useEffect(() => {
    const h = hearts.current;
    return () => h?.dispose();
  }, []);

  // The spoken line goes with the last hearts, so the next click is announced again.
  useEffect(() => {
    if (bursts.size === 0) setSaid("");
  }, [bursts]);

  const click = (id: string, name: string) => {
    hearts.current?.click(id);
    setSaid(petsCopy.happy(name));
  };

  return (
    <>
      {seats.map((s) => {
        const burst = bursts.get(s.id);
        const specs = burst ? heartSpecs(s.id, burst.n).slice(0, reduced ? 1 : 3) : [];
        return (
          <button
            key={s.id}
            type="button"
            data-pet-seat={s.id}
            ref={(el) => {
              if (el) store.els.set(s.id, el);
              else store.els.delete(s.id);
            }}
            aria-label={petsCopy.label(s.name)}
            onClick={() => click(s.id, s.name)}
            className="invisible absolute top-0 left-0 cursor-pointer rounded-sm bg-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
          >
            {burst && (
              <span
                key={burst.n}
                aria-hidden="true"
                data-pet-hearts={s.id}
                className="pointer-events-none absolute bottom-full left-1/2 flex h-0 w-0"
              >
                {specs.map((h, i) => (
                  <span
                    key={i}
                    className={`absolute bottom-0 text-danger ${reduced ? "" : "pet-heart"}`}
                    style={{
                      left: reduced ? -5 : h.dx - 5,
                      ...(reduced ? {} : { animationDelay: `${h.delay}ms` }),
                    }}
                  >
                    <Heart />
                  </span>
                ))}
              </span>
            )}
          </button>
        );
      })}
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  );
}
