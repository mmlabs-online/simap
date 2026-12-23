/** Keys 1, 2, 3 choose a move (GAM-11 *Reduced motion and accessibility*). Pure code. */
import { PET_MOVES, type PetMove } from "./rules";

export type MoveKey = {
  key: string;
  code: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  isComposing?: boolean;
  target?: unknown;
};

const isTextInput = (target: unknown): boolean => {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  return (
    !!el && (el.isContentEditable === true || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? ""))
  );
};

export function moveForKey(e: MoveKey): PetMove | null {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return null;
  if (isTextInput(e.target)) return null;
  // The code covers layouts whose digit row types other characters.
  const digit = /^[123]$/.test(e.key) ? e.key : /^(?:Digit|Numpad)([123])$/.exec(e.code)?.[1];
  return digit ? PET_MOVES[Number(digit) - 1]! : null;
}

/**
 * The sheet's `keydown` as React hands it over. The browser's event is passed on as it is: its fields are getters on
 * the prototype, so a copy would lose `repeat` and the modifiers.
 */
export function moveForKeyDown(e: { nativeEvent: MoveKey }): PetMove | null {
  return moveForKey(e.nativeEvent);
}
