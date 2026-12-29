/** One big button from several sources (GAM-21): Space and any number of fingers or mouse pointers. Pure code. */

export type HoldInput = {
  /** `source` went down or up. The button is down while any source is. */
  set: (source: string, down: boolean, at: number) => void;
  /** The window lost focus or was hidden: nothing is held any more. */
  releaseAll: (at: number) => void;
};

export function createHoldInput(onChange: (down: boolean, at: number) => void): HoldInput {
  const held = new Set<string>();
  return {
    set(source, down, at) {
      const before = held.size > 0;
      if (down) held.add(source);
      else held.delete(source);
      if (held.size > 0 !== before) onChange(!before, at);
    },
    releaseAll(at) {
      if (held.size === 0) return;
      held.clear();
      onChange(false, at);
    },
  };
}

/** Oldest event time that is still believed, ms. */
const STALE_MS = 1000;

/**
 * The time of a DOM event on the `performance.now` base. Some WebViews give 0 or another clock: a stamp that is not in
 * the last second falls back to `now`.
 */
export function eventTime(timeStamp: number, now: number): number {
  return timeStamp > 0 && timeStamp <= now && now - timeStamp <= STALE_MS ? timeStamp : now;
}
