/**
 * Whether a focus change closes the open picker. Only a move to a known element outside the composer
 * box does; a null target (a tap on a non-focusable area) is left to the pointerdown handler.
 */
export function closesOnFocusOut(relatedIsElement: boolean, relatedInsideBox: boolean): boolean {
  return relatedIsElement && !relatedInsideBox;
}
