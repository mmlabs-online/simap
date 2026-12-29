import type { Box } from "@/lib/sprites/xidach-board";
import { xidachMapCopy } from "../copy/xidach";

/**
 * The pixel button over the xì dách table on the near member's own screen (GAM-16): **Open a round** or **Join**. It is
 * a button, so a click never starts a walk.
 */
export function XidachOverlay({
  at,
  button,
  onPress,
}: {
  at: Box;
  button: "open" | "join" | null;
  onPress: () => void;
}) {
  if (!button) return null;
  const copy = xidachMapCopy.button[button];
  return (
    <button
      type="button"
      data-map-xidach=""
      aria-haspopup="dialog"
      aria-label={copy.label}
      onClick={onPress}
      className="group absolute z-20 flex min-h-control cursor-pointer flex-col items-center justify-end focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
      style={{ left: at.x, top: at.y, width: at.w }}
    >
      <span className="rounded-md bg-pixel-primary px-2 py-1 text-label whitespace-nowrap text-on-action shadow-pixel group-hover:bg-pixel-hover">
        {copy.text}
      </span>
      <span
        aria-hidden="true"
        className="size-0 border-x-4 border-t-4 border-x-transparent border-t-pixel-primary"
      />
    </button>
  );
}
