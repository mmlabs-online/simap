import type { DrawList } from "@/lib/sprites/placement";
import type { Zoom } from "@/lib/sprites/layout";
import { KIOSK_BOARD, kioskBuyAnchor } from "@/lib/sprites/kiosk";
import { screenRect } from "@/lib/sprites/zoom";
import { lotteryCopy } from "../copy/lottery";
import { BUBBLE_H } from "./SeatOverlay";

type Buy = {
  onBuy: () => void;
  /** A draw moment is playing: keep the button clear of the rolling board and the result bubble. */
  lifted: boolean;
};

type Props = {
  list: DrawList;
  zoom: Zoom;
  onOpen: () => void;
  /** The Buy button (GAM-04): given only to the near, checked-in member's own screen while a draw is selling. */
  buy?: Buy;
};

/** Button box in screen px: 64 px wide, 44 px high (the touch target), 4 px clear of the sprite. */
const BUY_W = 64;
const BUY_H = 44;
const BUY_GAP = 4;

/**
 * The button over the placed SiLoteri kiosk on the check-in map (GAM-04): opens the panel for anyone viewing the room.
 * It is a button, so a click never starts a walk; Enter and Space follow the native click. The Buy button is its
 * sibling (never nested), right after it in DOM order, so Tab reaches it next.
 */
export function KioskOverlay({ list, zoom, onOpen, buy }: Props) {
  if (!list.kiosk) return null;
  const r = screenRect(list.kiosk, list.bounds, zoom);
  return (
    <>
      <button
        type="button"
        data-map-kiosk=""
        aria-haspopup="dialog"
        aria-label={lotteryCopy.kiosk.label}
        onClick={onOpen}
        className="absolute cursor-pointer rounded-sm hover:outline-2 hover:outline-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
        style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
      />
      {buy && <KioskBuyButton list={list} zoom={zoom} buy={buy} />}
    </>
  );
}

/** How far the Buy button moves up during a draw moment, clear of the rolling board and the result bubble. */
export const kioskBuyLift = (lifted: boolean, zoom: Zoom): number =>
  lifted ? Math.max(BUBBLE_H + 2, (KIOSK_BOARD.h + KIOSK_BOARD.gap) * zoom) : 0;

/** The pixel Buy button floating above the kiosk art (GAM-04 *Buy button*). Does not open the panel or start a walk. */
export function KioskBuyButton({ list, zoom, buy }: { list: DrawList; zoom: Zoom; buy: Buy }) {
  if (!list.kiosk) return null;
  const lift = kioskBuyLift(buy.lifted, zoom);
  const at = kioskBuyAnchor(list.kiosk, list.bounds, zoom, {
    width: BUY_W,
    height: BUY_H,
    gap: BUY_GAP,
    lift,
  });
  return (
    <button
      type="button"
      data-map-kiosk-buy=""
      aria-haspopup="dialog"
      aria-label={lotteryCopy.kiosk.buyLabel}
      onClick={buy.onBuy}
      className="group absolute flex min-h-control w-16 cursor-pointer flex-col items-center justify-end focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
      style={{ left: at.left, top: at.top }}
    >
      <span className="rounded-md bg-pixel-primary px-3 py-1 text-label text-on-action shadow-pixel group-hover:bg-pixel-hover">
        {lotteryCopy.kiosk.buy}
      </span>
      <span
        aria-hidden="true"
        className="size-0 border-x-4 border-t-4 border-x-transparent border-t-pixel-primary"
      />
    </button>
  );
}
