/** The library key of the SiLoteri kiosk (LAY-07, GAM-04, OQ-270: at most one per org). */
export const KIOSK_KEY = "kiosk.lottery";

/** True when the layout places the SiLoteri kiosk: the check-in page reads the lottery state only then (SIM-219). */
export const kioskPlaced = (fixtures: readonly { sprite: string }[]): boolean =>
  fixtures.some((f) => f.sprite === KIOSK_KEY);
