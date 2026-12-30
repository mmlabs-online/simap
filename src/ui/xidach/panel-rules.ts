import type { Sheet, SheetIntent } from "@/lib/xidach/sheet";

/* The rules of the panel that leaves the chat usable (GAM-16 *Chatting while playing*, D273). */

export type Shell = "closed" | "panel" | "dialog";

/**
 * On a wide screen an own round is a panel; the open and bet forms stay a dialog, also when they end or load. A form
 * that already shows its round follows it into the panel.
 */
export function isPanel(
  wide: boolean,
  intent: SheetIntent["kind"] | undefined,
  sheet: Sheet["kind"],
): boolean {
  if (!wide || sheet === "closed") return false;
  return intent === "round" || sheet === "waiting" || sheet === "play" || sheet === "result";
}

/**
 * Where the focus goes after a render; null = it stays where it is. `section`: the panel itself. `body`: the text of
 * the dialog, never a control, so that a key meant for the chat presses nothing. `opener`: what closing returns to.
 */
export function focusMove(o: {
  was: Shell;
  now: Shell;
  /** The member opened it: a button, never a change of the round. */
  byHand: boolean;
  /** The focus was in the panel. */
  inside: boolean;
  /** Nothing has the focus. */
  lost: boolean;
  /** The window became too narrow for the panel. */
  narrowed: boolean;
  /** The dialog took the focus from outside the sheet, and gives it back itself. */
  tookOutside: boolean;
}): "section" | "body" | "opener" | null {
  if (o.now === "panel") {
    if (o.byHand) return "section";
    if (o.was === "dialog") return o.tookOutside ? null : "section";
    return o.inside && o.lost ? "section" : null;
  }
  if (o.was !== "panel") return null;
  if (o.now === "closed") return o.inside && o.lost ? "opener" : null;
  return o.narrowed ? "body" : null;
}

/** The sheet must not open by itself: a modal would take the typing from a field, a panel does not. */
export function isBusy(o: { modal: boolean; field: boolean; panel: boolean }): boolean {
  return o.modal || (o.field && !o.panel);
}

/** Escape inside the panel is X, once per press, and nothing else hears it. */
export function panelKey(
  e: { key: string; repeat: boolean; preventDefault: () => void; stopPropagation: () => void },
  close: () => void,
): void {
  if (e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) close();
}
