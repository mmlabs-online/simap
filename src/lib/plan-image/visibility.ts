export const PLAN_SHOWN_KEY = "simap.plan-image-shown";

/** The per-browser show/hide choice of the plan image: shown unless "0" is stored or storage fails closed to shown. */
export function loadPlanShown(getStorage: () => Pick<Storage, "getItem">): boolean {
  try {
    return getStorage().getItem(PLAN_SHOWN_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Stores the choice; blocked storage is ignored (the choice then lasts for this page only). */
export function writePlanShown(getStorage: () => Pick<Storage, "setItem">, shown: boolean): void {
  try {
    getStorage().setItem(PLAN_SHOWN_KEY, shown ? "1" : "0");
  } catch {
    // Storage blocked: nothing to do.
  }
}
