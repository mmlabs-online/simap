"use client";

import { useId } from "react";
import type { Digit, Pick } from "@/lib/lottery/picker";
import { lotteryCopy } from "../copy/lottery";

const DIGITS: readonly Digit[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * The shape of the flat top-left highlight dot of a chosen ball (style guide §4: no gradients, light from the top-left).
 * Position and colour are set per use, so no two classes of the same property compete.
 */
const DOT = "after:absolute after:size-1 after:rounded-full";

/** A small chosen ball (a number chip such as "My tickets"): same flat fill, shadow and highlight dot as the big balls. */
export const BALL_CHIP = `relative flex h-9 min-w-11 items-center justify-center rounded-full bg-pixel-primary px-2 text-label font-semibold tabular-nums text-on-action shadow-pixel ${DOT} after:top-1 after:left-2 after:bg-surface/50`;

/**
 * One row of ten balls 0-9 that picks one digit (GAM-05): a labelled radio group of native radios, so the arrow keys,
 * Tab and Space work without custom key code. Selection shows as fill, bold digit and outline, not colour alone.
 */
export function DigitRow({
  label,
  value,
  onPick,
}: {
  label: string;
  value: Digit | null;
  onPick: (d: Digit) => void;
}) {
  const id = useId();
  const legendId = `${id}-legend`;
  return (
    <fieldset role="radiogroup" aria-labelledby={legendId} className="m-0 flex flex-col gap-1 p-0">
      <legend id={legendId} className="text-caption text-text-secondary">
        {label}
      </legend>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10 sm:gap-1">
        {DIGITS.map((d) => (
          <label key={d} className="flex cursor-pointer justify-center">
            <input
              type="radio"
              name={id}
              value={d}
              checked={value === d}
              onChange={() => onPick(d)}
              className="peer sr-only"
            />
            <span
              className={`relative flex size-11 items-center justify-center rounded-full border-2 border-border-strong bg-surface text-label tabular-nums text-text-primary sm:size-10 ${DOT} after:top-1 after:left-1 after:bg-transparent peer-checked:border-pixel-primary peer-checked:bg-pixel-primary peer-checked:font-semibold peer-checked:text-on-action peer-checked:shadow-pixel peer-checked:outline-2 peer-checked:outline-offset-2 peer-checked:outline-text-primary peer-checked:after:bg-surface/50 peer-focus-visible:outline-4 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pixel-primary`}
            >
              {d}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The ticket being built as three large balls; one labelled image for screen readers. */
export function PickBalls({ pick }: { pick: Pick }) {
  return (
    <div
      role="img"
      aria-label={lotteryCopy.sheet.yourNumber(pick)}
      className="flex justify-center gap-4"
    >
      {pick.map((d, i) =>
        d === null ? (
          <span
            key={i}
            className="flex size-14 items-center justify-center rounded-full border-2 border-dashed border-border-strong text-title text-text-secondary sm:size-18"
          >
            –
          </span>
        ) : (
          <span
            key={i}
            className={`relative flex size-14 items-center justify-center rounded-full bg-pixel-primary text-title font-semibold tabular-nums text-on-action shadow-pixel sm:size-18 ${DOT} after:top-2 after:left-2 after:bg-surface/50`}
          >
            {d}
          </span>
        ),
      )}
    </div>
  );
}
