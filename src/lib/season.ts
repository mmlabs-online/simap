import { ACCOUNT_ID_KEY, ORG_ID_KEY_PREFIX, UUID_RE } from "./identity/device-keys";

/** Format of a season key; the same expression is the check on `org_settings.season` (drift guard in season.test.ts). */
export const SEASON_KEY_RE = /^[a-z][a-z0-9-]{0,31}$/;

/** SHL-06: the fixed set of effect kinds. A new kind is new code (OQ-127). */
export const EFFECT_KEYS = ["snowfall", "season-cursor"] as const;
export type EffectKey = (typeof EFFECT_KEYS)[number];
/** Format of an effect key; the same element expression is in org_settings_effects_check (drift guard). */
export const EFFECT_KEY_RE = /^[a-z][a-z0-9-]{0,31}$/;
export const EFFECTS_MAX = 8;

/** SHL-04: the season list in code. To add a season, add an entry here (and its palette file); no migration. */
export const SEASONS = [
  { key: "christmas", name: "Christmas", effects: ["snowfall", "season-cursor"] },
] as const satisfies readonly { key: string; name: string; effects: readonly EffectKey[] }[];

export type Season = (typeof SEASONS)[number]["key"];

/** A listed key returns itself; anything else (unknown, empty, wrong type) is "no season". */
export function parseSeason(v: unknown): Season | null {
  return SEASONS.find((s) => s.key === v)?.key ?? null;
}

/** The effects a listed season defines; none for no season. */
export function seasonEffects(season: Season | null): readonly EffectKey[] {
  return SEASONS.find((s) => s.key === season)?.effects ?? [];
}

/** Known keys only, deduped, EFFECT_KEYS order; anything that is not an array gives []. */
export function parseEffects(v: unknown): EffectKey[] {
  if (!Array.isArray(v)) return [];
  return EFFECT_KEYS.filter((k) => v.includes(k));
}

/** SHL-06 effective rule: the season's effects that are also stored, in EFFECT_KEYS order; [] otherwise. */
export function effectiveEffects(season: unknown, stored: unknown): EffectKey[] {
  const defined = seasonEffects(parseSeason(season));
  return parseEffects(stored).filter((k) => defined.includes(k));
}

/** Device cache of the season per org, so the first paint already has it (SHL-04). Not a secret. */
export const SEASON_CACHE_PREFIX = "simap.season:";
/** The org last used on this device; sign-in and pre-org screens show its season (OQ-104). */
export const SEASON_LAST_ORG_KEY = "simap.season.last";
/** A returning tab re-reads the setting at most this often (OQ-105). */
export const SEASON_RECHECK_MS = 5 * 60_000;

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type SeasonRoot = { dataset: Record<string, string | undefined> };

export const seasonCacheKey = (orgId: string) => SEASON_CACHE_PREFIX + orgId.toLowerCase();

export function readCachedSeason(storage: ReadStorage, orgId: string): Season | null {
  try {
    return parseSeason(storage.getItem(seasonCacheKey(orgId)));
  } catch {
    return null;
  }
}

/** `null` removes the entry, so the cache does not grow. */
export function writeCachedSeason(storage: WriteStorage, orgId: string, season: Season | null) {
  try {
    if (season === null) storage.removeItem(seasonCacheKey(orgId));
    else storage.setItem(seasonCacheKey(orgId), season);
  } catch {
    // storage unavailable
  }
}

export function readLastOrg(storage: ReadStorage): string | null {
  try {
    const v = storage.getItem(SEASON_LAST_ORG_KEY);
    return v !== null && UUID_RE.test(v) ? v.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function writeLastOrg(storage: WriteStorage, orgId: string) {
  if (!UUID_RE.test(orgId)) return;
  try {
    storage.setItem(SEASON_LAST_ORG_KEY, orgId.toLowerCase());
  } catch {
    // storage unavailable
  }
}

/** Sets or removes `data-season`; never touches `data-theme` (the season is a separate axis from light/dark). */
export function applySeasonToRoot(root: SeasonRoot, season: Season | null) {
  if (season === null) delete root.dataset.season;
  else root.dataset.season = season;
}

/** Applies the season and remembers it for this org (and, when asked, as the device's last org). */
export function commitSeason(
  env: { storage: WriteStorage; root: SeasonRoot },
  orgId: string,
  season: Season | null,
  opts: { last?: boolean } = {},
) {
  applySeasonToRoot(env.root, season);
  writeCachedSeason(env.storage, orgId, season);
  if (opts.last) writeLastOrg(env.storage, orgId);
}

/**
 * What another tab's write to this org's cache entry means for this tab. `null` = ignore (other org, `.last`, `mm_*`
 * keys, a cleared storage or a non-local area).
 */
export function seasonFromStorageEvent(
  orgId: string,
  e: { key: string | null; newValue: string | null },
  fromLocal: boolean,
): { season: Season | null } | null {
  if (!fromLocal || e.key !== seasonCacheKey(orgId)) return null;
  return { season: parseSeason(e.newValue) };
}

export const recheckDue = (lastReadAt: number, now: number) =>
  now - lastReadAt >= SEASON_RECHECK_MS;

/** Reads the `GET /api/org/settings` body: a season or `null` (off), `undefined` when the body is unusable. */
export function readSeasonSetting(body: unknown): Season | null | undefined {
  if (typeof body !== "object" || body === null || !("season" in body)) return undefined;
  return parseSeason((body as { season: unknown }).season);
}

/**
 * Runs inline before first paint: sets `data-season` from the device cache of the org this account last entered, else
 * of the device's last org. A separate script from the theme one, so a failure here cannot drop `data-theme`. It only
 * sets the attribute (the server never renders it) and ignores anything that is not a listed key.
 */
export const SEASON_INIT_SCRIPT = `(function(){try{var s=localStorage,U=new RegExp(${JSON.stringify(UUID_RE.source)},"i"),o=null;try{var a=s.getItem(${JSON.stringify(ACCOUNT_ID_KEY)});if(a&&U.test(a)){var v=s.getItem(${JSON.stringify(ORG_ID_KEY_PREFIX)}+a.toLowerCase());if(v&&U.test(v))o=v.toLowerCase()}}catch(e){}if(!o){var l=s.getItem(${JSON.stringify(SEASON_LAST_ORG_KEY)});if(l&&U.test(l))o=l.toLowerCase()}if(!o)return;var x=s.getItem(${JSON.stringify(SEASON_CACHE_PREFIX)}+o);if(x&&${JSON.stringify(SEASONS.map((e) => e.key))}.indexOf(x)>=0)document.documentElement.dataset.season=x}catch(e){}})();`;
