const OFFSET_MS = 7 * 3600_000;

/** D79: the work date (`YYYY-MM-DD`) of an instant, a fixed UTC+7 day for every org (no DST). Throws on an invalid Date. */
export function workDateUtc7(now: Date): string {
  const t = now.getTime();
  if (Number.isNaN(t)) throw new RangeError("workDateUtc7: invalid Date");
  return new Date(t + OFFSET_MS).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 3600_000;

/** D79: milliseconds from `now` to the next UTC+7 midnight (a full day exactly at midnight). Throws on an invalid Date. */
export function msUntilNextWorkDate(now: Date): number {
  const t = now.getTime();
  if (Number.isNaN(t)) throw new RangeError("msUntilNextWorkDate: invalid Date");
  const into = (((t + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS;
  return DAY_MS - into;
}

/** D79: the UTC instant (ms) at which a work date (`YYYY-MM-DD`) ends, the next UTC+7 midnight. Throws on a malformed date. */
export function endOfWorkDate(workDate: string): number {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(workDate) ? Date.parse(`${workDate}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(t)) throw new RangeError("endOfWorkDate: malformed work date");
  return t - OFFSET_MS + DAY_MS;
}
