/** Width bounds and keyboard steps of the resizable check-in side panel (SIM-131, D133). */
export const PANEL_MIN_PX = 300;
export const PANEL_KEY_STEP_PX = 32;

/** The widest the panel may be: half the viewport, never below the minimum. */
export function panelMaxPx(viewport: number): number {
  if (!Number.isFinite(viewport)) return PANEL_MIN_PX;
  return Math.max(PANEL_MIN_PX, Math.floor(viewport / 2));
}

/** Keeps a panel width inside [min, max of viewport]; non-finite widths fall back to the minimum. */
export function clampPanelWidth(width: number, viewport: number): number {
  if (!Number.isFinite(width)) return PANEL_MIN_PX;
  return Math.min(panelMaxPx(viewport), Math.max(PANEL_MIN_PX, width));
}

/** The new width for a handle key press, or null when the key is not a resize key. */
export function panelWidthForKey(key: string, width: number, viewport: number): number | null {
  switch (key) {
    case "ArrowRight":
      return clampPanelWidth(width + PANEL_KEY_STEP_PX, viewport);
    case "ArrowLeft":
      return clampPanelWidth(width - PANEL_KEY_STEP_PX, viewport);
    case "Home":
      return PANEL_MIN_PX;
    case "End":
      return panelMaxPx(viewport);
    default:
      return null;
  }
}
