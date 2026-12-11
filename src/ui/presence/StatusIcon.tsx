import type { SVGProps } from "react";
import type { PresenceStatus } from "@/lib/presence/status";

/**
 * Original pixel-style icons of the four presence statuses (busy, in call, chill, need help) (PRE-10, D45) on a 16-unit grid, `currentColor` only.
 * Each has its own silhouette, so the status never relies on colour (D98). Decorative: the label is the text.
 */
const SHAPES: Record<PresenceStatus, string> = {
  // Busy: a no-entry ring with a bar.
  busy: "M5 1h6v2h2v2h2v6h-2v2h-2v2H5v-2H3v-2H1V5h2V3h2zM4 7v2h8V7z",
  // In call: a phone handset, ear piece top left, mouth piece bottom right.
  in_call: "M1 2h5v3H1zM3 5h3v2H3zM5 7h3v2H5zM7 9h3v2H7zM9 9h3v2H9zM10 11h5v3h-5z",
  // Chill: a smiley face (eyes and smile are cut out of the disc).
  chill:
    "M5 1h6v2h2v2h2v6h-2v2h-2v2H5v-2H3v-2H1V5h2V3h2zM5 5v2h2V5zM9 5v2h2V5zM4 9h2v1h4V9h2v2h-1v1H5v-1H4z",
  // Need help: a question mark.
  need_help: "M5 1h6v2H5zM3 3h3v3H3zM10 3h3v4h-3zM8 7h3v2H8zM7 9h3v2H7zM7 13h3v2H7z",
};

export function StatusIcon({
  status,
  ...rest
}: { status: PresenceStatus } & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children">) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      fillRule="evenodd"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={SHAPES[status]} />
    </svg>
  );
}
