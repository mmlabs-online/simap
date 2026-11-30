import { ZOOM_LEVELS, type Zoom } from "@/lib/sprites/layout";
import { stepZoom } from "@/lib/sprites/zoom";
import { Button } from "../Button";
import { roomlayoutCopy } from "../copy/roomlayout";

type Props = { zoom: Zoom; onZoom: (zoom: Zoom) => void; allowed?: readonly Zoom[] };

/** The 1x/2x/3x/4x buttons. A level not in `allowed` is disabled (canvas budget). */
export function ZoomControl({ zoom, onZoom, allowed = ZOOM_LEVELS }: Props) {
  return (
    <div role="group" aria-label={roomlayoutCopy.zoomLabel} className="flex gap-2">
      {ZOOM_LEVELS.map((z) => (
        <Button
          key={z}
          variant="tonal"
          size="sm"
          aria-pressed={z === zoom}
          disabled={!allowed.includes(z)}
          onClick={() => onZoom(z)}
          className="aria-pressed:border-text-primary aria-pressed:font-semibold"
        >
          {roomlayoutCopy.zoomOption(z)}
        </Button>
      ))}
    </div>
  );
}

/** The compact `- x1 +` stepper: one allowed level per press, disabled at the ends. */
export function ZoomStepper({ zoom, onZoom, allowed = ZOOM_LEVELS }: Props) {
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
        className="min-w-10 text-center text-label font-semibold text-text-primary"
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
