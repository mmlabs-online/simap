/**
 * Where the rail flyout goes (fixed position, viewport coordinates): right of the trigger, top-aligned,
 * pulled up when it would run past the bottom, never above the top margin.
 */
export function flyoutPosition(
  trigger: { top: number; right: number },
  height: number,
  viewportHeight: number,
  gap = 8,
  margin = 8,
): { top: number; left: number } {
  const maxTop = viewportHeight - margin - height;
  return { top: Math.max(margin, Math.min(trigger.top, maxTop)), left: trigger.right + gap };
}
