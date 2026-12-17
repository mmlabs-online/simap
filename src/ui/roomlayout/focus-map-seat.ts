export const FOUND_MS = 3000;

type MapFrame = { scrollTo: (o: ScrollToOptions) => void };
type TagEl = Pick<SeatEl, "setAttribute" | "removeAttribute">;

/**
 * Focuses a lobby character on the map (PRE-06, PRE-16): the frame scrolls to `to` (eased unless reduced motion) and the
 * character's follow tag carries `data-found` for FOUND_MS. A character has no focusable element, so focus stays on the
 * trigger. Returns the cleanup.
 */
export function focusMapMember(
  frame: MapFrame,
  tag: TagEl | null,
  to: { left: number; top: number },
  o: {
    reduced: boolean;
    setTimer: (fn: () => void, ms: number) => number;
    clearTimer: (t: number) => void;
  },
): (() => void) | undefined {
  frame.scrollTo({ left: to.left, top: to.top, behavior: o.reduced ? "auto" : "smooth" });
  if (!tag) return undefined;
  tag.setAttribute("data-found", "");
  const t = o.setTimer(() => tag.removeAttribute("data-found"), FOUND_MS);
  return () => {
    o.clearTimer(t);
    tag.removeAttribute("data-found");
  };
}

type SeatEl = {
  focus: (o?: { preventScroll: boolean }) => void;
  scrollIntoView: (o: ScrollIntoViewOptions) => void;
  setAttribute: (n: string, v: string) => void;
  removeAttribute: (n: string) => void;
};

/**
 * Focuses and centres a map seat. With `flash` (PRE-12) the camera eases (instant when reduced motion)
 * and the seat carries `data-found` for FOUND_MS. `preventScroll` stops focus() from jumping first.
 * Returns the cleanup.
 */
export function focusMapSeat(
  el: SeatEl,
  o: {
    flash: boolean;
    reduced: boolean;
    setTimer: (fn: () => void, ms: number) => number;
    clearTimer: (t: number) => void;
  },
): (() => void) | undefined {
  if (!o.flash) {
    el.focus();
    el.scrollIntoView({ block: "center", inline: "center" });
    return undefined;
  }
  el.focus({ preventScroll: true });
  el.scrollIntoView({
    block: "center",
    inline: "center",
    behavior: o.reduced ? "auto" : "smooth",
  });
  el.setAttribute("data-found", "");
  const t = o.setTimer(() => el.removeAttribute("data-found"), FOUND_MS);
  return () => {
    o.clearTimer(t);
    el.removeAttribute("data-found");
  };
}
