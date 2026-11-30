import type { Zoom } from "@/lib/sprites/layout";
import { stepZoom, zoomLevels } from "@/lib/sprites/zoom";
import { Button } from "../Button";
import { roomlayoutCopy } from "../copy/roomlayout";

type Props = { zoom: Zoom; onZoom: (zoom: Zoom) => void; allowed?: readonly Zoom[] };

/** The `- x1.0 +` stepper: one 0.1 level per press, disabled at the ends. */
export function ZoomStepper({ zoom, onZoom, allowed = zoomLevels() }: Props) {
  const down = stepZoom(zoom, allowed, -1);
  const up = stepZoom(zoom, allowed, 1);
  return (
    <div
      role="group"
      aria-label={roomlayoutCopy.zoomLabel}
      className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-card"
    >
      <Button
        variant="text"
        size="sm"
        aria-label={roomlayoutCopy.zoomOut}
        disabled={down === null}
        onClick={() => down !== null && onZoom(down)}
      >
        {roomlayoutCopy.zoomOutSymbol}
      </Button>
      <span
        aria-live="polite"
        className="min-w-12 text-center tabular-nums text-label font-semibold text-text-primary"
      >
        {roomlayoutCopy.zoomStepLevel(zoom)}
      </span>
      <Button
        variant="text"
        size="sm"
        aria-label={roomlayoutCopy.zoomIn}
        disabled={up === null}
        onClick={() => up !== null && onZoom(up)}
      >
        {roomlayoutCopy.zoomInSymbol}
      </Button>
    </div>
  );
}
