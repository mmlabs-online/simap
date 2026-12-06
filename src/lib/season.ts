/** Format of a season key; the same expression is the check on `org_settings.season` (drift guard in season.test.ts). */
export const SEASON_KEY_RE = /^[a-z][a-z0-9-]{0,31}$/;

/** SHL-04: the season list in code. To add a season, add an entry here (and its palette file); no migration. */
export const SEASONS = [{ key: "christmas", name: "Christmas" }] as const;

export type Season = (typeof SEASONS)[number]["key"];

/** A listed key returns itself; anything else (unknown, empty, wrong type) is "no season". */
export function parseSeason(v: unknown): Season | null {
  return SEASONS.find((s) => s.key === v)?.key ?? null;
}
