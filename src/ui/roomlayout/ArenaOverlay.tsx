import { ARENA_HEADROOM } from "@/lib/sprites/arena";
import { kioskBuyAnchor } from "@/lib/sprites/kiosk";
import type { Zoom } from "@/lib/sprites/layout";
import type { DrawList } from "@/lib/sprites/placement";
import { petBattleCopy } from "../copy/pet-battle";

type Props = {
  list: DrawList;
  zoom: Zoom;
  button: "battle" | "accept" | "go" | null;
  onPress: () => void;
  /** Screen px above the resting place. */
  lift?: number;
};

/** Button box in screen px: 72 px wide, 44 px high (the touch target), 4 px clear of the sprite. */
const W = 72;
const H = 44;
const GAP = 4;

/**
 * The pixel button floating above the pet arena (GAM-09): **Battle**, or **Accept** while another member waits (from
 * far away it walks there first). It is a button, so a click never starts a walk.
 */
export function ArenaOverlay({ list, zoom, button, onPress, lift = 0 }: Props) {
  if (!list.arena || !button) return null;
  const at = kioskBuyAnchor(list.arena, list.bounds, zoom, {
    width: W,
    height: H,
    gap: GAP,
    lift,
    headroom: ARENA_HEADROOM,
  });
  const copy = petBattleCopy.map[button];
  return (
    <button
      type="button"
      data-map-arena=""
      aria-haspopup="dialog"
      aria-label={copy.label}
      onClick={onPress}
      className="group absolute z-20 flex min-h-control w-18 cursor-pointer flex-col items-center justify-end focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
      style={{ left: at.left, top: at.top }}
    >
      <span className="rounded-md bg-pixel-primary px-3 py-1 text-label text-on-action shadow-pixel group-hover:bg-pixel-hover">
        {copy.text}
      </span>
      <span
        aria-hidden="true"
        className="size-0 border-x-4 border-t-4 border-x-transparent border-t-pixel-primary"
      />
    </button>
  );
}
