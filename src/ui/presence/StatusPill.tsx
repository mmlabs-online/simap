import type { Ref } from "react";
import type { PresenceStatus } from "@/lib/presence/status";
import { PILL_H } from "@/lib/sprites/tag-layout";
import { presenceCopy } from "../copy/presence";
import { StatusIcon } from "./StatusIcon";

/** Literal class names so Tailwind finds them. White text on a solid fill, AA (PRE-10, D172). */
const TONE: Record<PresenceStatus, string> = {
  busy: "bg-status-busy",
  in_call: "bg-status-call",
  chill: "bg-status-chill",
  need_help: "bg-status-help",
};

/**
 * The status pill above a name tag on the room map (PRE-10, D172): icon + lower-case label on the status colour, in
 * fixed screen px so it keeps its size at every zoom (D80). `compact` drops the label (icon only) in a crowded layout.
 * Decorative like the tag: the seat button's label carries the status text.
 */
export function StatusPill({
  status,
  left,
  top,
  width,
  compact = false,
  className = "",
  ref,
  ...rest
}: {
  status: PresenceStatus;
  /** Position in overlay px; omitted for a follower, whose position is written per frame (`className`, `ref`). */
  left?: number;
  top?: number;
  width: number;
  compact?: boolean;
  className?: string;
  ref?: Ref<HTMLSpanElement>;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <span
      aria-hidden="true"
      ref={ref}
      {...rest}
      data-status-pill={status}
      data-compact={compact ? "" : undefined}
      className={`pointer-events-none absolute z-10 flex items-center gap-1 rounded-full px-2 text-caption leading-none font-semibold whitespace-nowrap text-on-action ${TONE[status]} ${className}`}
      style={{ left, top, width, height: PILL_H }}
    >
      <StatusIcon status={status} data-status-icon={status} className="size-3 shrink-0" />
      {compact ? null : <span>{presenceCopy.status.pill[status]}</span>}
    </span>
  );
}
