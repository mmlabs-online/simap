import type { SeatView, Zoom } from "./layout";
import type { SeatBox } from "./placement";
import { allowedZooms, screenRect } from "./zoom";

/** Highest zoom of an exported image: sharp enough to read, small enough to save. */
export const EXPORT_ZOOM_MAX = 2;
const FILE_NAME_MAX = 80;
export const LABEL_CHAR_W = 7;
export const LABEL_LINE_H = 14;
export const LABEL_PAD = 3;
const LABEL_GAP = 2;

/** `<room code>.png` with characters that are unsafe in file names replaced; Vietnamese diacritics are kept. */
export function exportFileName(roomCode: string): string {
  const clean = roomCode
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, FILE_NAME_MAX)
    .trim();
  return `${clean === "" ? "room" : clean}.png`;
}

/** The largest allowed zoom up to 2.0 for the image of a room of `bounds`, or null when no level fits the canvas budget. */
export function exportZoom(bounds: { w: number; h: number }): Zoom | null {
  const fit = allowedZooms(bounds, 1).filter((z) => z <= EXPORT_ZOOM_MAX);
  return fit.length === 0 ? null : fit[fit.length - 1]!;
}

export type SeatLabel = {
  code: string;
  /** The occupant's name, when the seat has one. */
  name: string | null;
  /** The plate box in canvas px, inside the canvas. */
  left: number;
  top: number;
  w: number;
  h: number;
};

/** One label per seat, centred under the seat box and clamped to the canvas (`bounds` room px at `zoom`). */
export function seatLabels(
  seats: readonly SeatBox[],
  views: Readonly<Record<string, SeatView>>,
  bounds: { x: number; y: number; w: number; h: number },
  zoom: Zoom,
): SeatLabel[] {
  const canvasW = Math.round(bounds.w * zoom);
  const canvasH = Math.round(bounds.h * zoom);
  return seats.map((seat) => {
    const raw = views[seat.id]?.name?.trim();
    const name = raw ? raw : null;
    const chars = Math.max(seat.code.length, name?.length ?? 0);
    const w = Math.min(canvasW, chars * LABEL_CHAR_W + 2 * LABEL_PAD);
    const h = Math.min(canvasH, (name ? 2 : 1) * LABEL_LINE_H + 2 * LABEL_PAD);
    const box = screenRect(seat, bounds, zoom);
    const left = Math.max(0, Math.min(box.left + box.width / 2 - w / 2, canvasW - w));
    const top = Math.max(0, Math.min(box.top + box.height + LABEL_GAP, canvasH - h));
    return { code: seat.code, name, left: Math.round(left), top: Math.round(top), w, h };
  });
}
