import type { SVGProps } from "react";
import type { PresenceStatus } from "@/lib/presence/status";

/**
 * Original pixel-style icons of the four presence statuses (PRE-10, D45) on a 16-unit grid, `currentColor` only.
 * Each has its own silhouette, so the status never relies on colour (D98). Decorative: the label is the text.
 */
const SHAPES: Record<PresenceStatus, string> = {
  // Busy: a no-entry ring with a bar.
  busy: "M5 1h6v2h2v2h2v6h-2v2h-2v2H5v-2H3v-2H1V5h2V3h2zM4 7v2h8V7z",
  // In a meeting: two heads and shoulders.
  meeting: "M2 3h4v4H2zM1 9h6v5H1zM10 3h4v4h-4zM9 9h6v5H9z",
  // At lunch: a fork (left) and a knife (right).
  lunch: "M2 1h2v5h1V1h2v5h1v2H6v7H4V8H1V6h1zM11 1h3v14h-2V9h-2V3z",
  // Focus: headphones.
  focus: "M4 2h8v2h2v8h-3V8h2V5h-1V4H5v1H4v3h2v4H3V4h1z",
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
