import type { DrawList } from "@/lib/sprites/placement";
import type { Zoom } from "@/lib/sprites/layout";
import { screenRect } from "@/lib/sprites/zoom";
import { lotteryCopy } from "../copy/lottery";

type Props = {
  list: DrawList;
  zoom: Zoom;
  onOpen: () => void;
};

/**
 * One button over the placed SiLoteri kiosk on the check-in map (GAM-04): opens the panel for anyone viewing the room.
 * It is a button, so a click never starts a walk; Enter and Space follow the native click.
 */
export function KioskOverlay({ list, zoom, onOpen }: Props) {
  if (!list.kiosk) return null;
  const r = screenRect(list.kiosk, list.bounds, zoom);
  return (
    <button
      type="button"
      data-map-kiosk=""
      aria-haspopup="dialog"
      aria-label={lotteryCopy.kiosk.label}
      onClick={onOpen}
      className="absolute cursor-pointer rounded-sm hover:outline-2 hover:outline-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
      style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
    />
  );
}
