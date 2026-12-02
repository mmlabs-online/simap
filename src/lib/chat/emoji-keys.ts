export type PickerKeyAction = "none" | "close" | "pickFirst" | "swallow";

/**
 * What a key does inside the emoji picker. Esc closes it. Enter in the search field never reaches the
 * composer form (it would send the draft): it picks the first result, or does nothing when there is none.
 */
export function pickerKeyAction(
  key: string,
  targetIsSearch: boolean,
  hasResults: boolean,
): PickerKeyAction {
  if (key === "Escape") return "close";
  if (key === "Enter" && targetIsSearch) return hasResults ? "pickFirst" : "swallow";
  return "none";
}

/**
 * Whether a focus change closes the open picker. Only a move to a known element outside the composer
 * box does; a null target (a tap on a non-focusable area) is left to the pointerdown handler.
 */
export function closesOnFocusOut(relatedIsElement: boolean, relatedInsideBox: boolean): boolean {
  return relatedIsElement && !relatedInsideBox;
}
