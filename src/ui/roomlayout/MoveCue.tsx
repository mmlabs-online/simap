import { movementCopy } from "../copy/movement";

/** The "can't reach" cue on a tile (PRE-09): an outline and an X, plus text for screen readers; not colour alone. */
export function MoveCue({
  rect,
  label = movementCopy.cantReach,
}: {
  label?: string;
  rect: { left: number; top: number; width: number; height: number };
}) {
  return (
    <div
      data-move-cue
      className="pointer-events-none absolute z-10 motion-safe:animate-pulse"
      style={rect}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 10 10"
        className="size-full text-danger"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      >
        <rect x="0.5" y="0.5" width="9" height="9" />
        <path d="M2.5 2.5 7.5 7.5M7.5 2.5 2.5 7.5" />
      </svg>
      <span role="status" className="sr-only">
        {label}
      </span>
    </div>
  );
}
