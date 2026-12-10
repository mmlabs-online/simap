/**
 * The destination marker of a click move: two rings spread out on the floor of the clicked tile and fade, as in a
 * game. Decorative only (the character walking is the feedback for screen readers); no pointer events. With reduced
 * motion the rings show still and leave with the marker.
 */
export function MoveMarker({
  rect,
}: {
  rect: { left: number; top: number; width: number; height: number };
}) {
  return (
    <div
      data-move-marker
      aria-hidden="true"
      className="pointer-events-none absolute z-10"
      style={rect}
    >
      <svg
        viewBox="0 0 20 20"
        className="size-full overflow-visible text-workspace-primary"
        fill="none"
        stroke="currentColor"
      >
        <ellipse className="move-marker-ring" cx="10" cy="13" rx="8" ry="4" strokeWidth="1.5" />
        <ellipse
          className="move-marker-ring move-marker-ring-late"
          cx="10"
          cy="13"
          rx="8"
          ry="4"
          strokeWidth="1"
        />
        <circle
          className="move-marker-dot"
          cx="10"
          cy="13"
          r="1.5"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    </div>
  );
}
