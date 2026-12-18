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
  { key: "tet", name: "Tết (Lunar New Year)", effects: ["snowfall", "season-cursor"] },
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

/** The season of an org and the effects that are on for it (effective: only effects the season defines). */
export type SeasonState = { season: Season | null; effects: EffectKey[] };

/**
 * Attribute contract for the effect layers (SIM-143 snow, SIM-144 cursor): `<html data-season-snow="on">` and
 * `<html data-season-cursor="on">`. Present only together with `data-season`; absent otherwise (never "off").
 */
export const EFFECT_ATTR = {
  snowfall: "data-season-snow",
  "season-cursor": "data-season-cursor",
} as const satisfies Record<EffectKey, string>;
/** The same attributes as `dataset` names. */
export const EFFECT_DATASET = {
  snowfall: "seasonSnow",
  "season-cursor": "seasonCursor",
} as const satisfies Record<EffectKey, string>;
export const EFFECT_ATTR_ON = "on";

/** Device cache of the effective effects per org: the keys joined with "," (no JSON). Not a secret. */
export const EFFECTS_CACHE_PREFIX = "simap.effects:";
export const effectsCacheKey = (orgId: string) => EFFECTS_CACHE_PREFIX + orgId.toLowerCase();

/** A comma-joined list; known keys only, deduped, EFFECT_KEYS order. */
export function parseEffectsList(raw: string | null | undefined): EffectKey[] {
  return raw ? parseEffects(raw.split(",")) : [];
}

export function readCachedEffects(storage: ReadStorage, orgId: string): EffectKey[] {
  try {
    return parseEffectsList(storage.getItem(effectsCacheKey(orgId)));
  } catch {
    return [];
  }
}

/** An empty list removes the entry, so the cache does not grow. */
export function writeCachedEffects(storage: WriteStorage, orgId: string, effects: EffectKey[]) {
  try {
    if (effects.length === 0) storage.removeItem(effectsCacheKey(orgId));
    else storage.setItem(effectsCacheKey(orgId), effects.join(","));
  } catch {
    // storage unavailable
  }
}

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

/**
 * The one place effect attributes are set: the season first, then each effect only when the season lists and defines
 * it, so an effect attribute never exists without `data-season`.
 */
export function applySeasonStateToRoot(root: SeasonRoot, state: SeasonState) {
  applySeasonToRoot(root, state.season);
  const on = effectiveEffects(state.season, state.effects);
  for (const k of EFFECT_KEYS) {
    if (on.includes(k)) root.dataset[EFFECT_DATASET[k]] = EFFECT_ATTR_ON;
    else delete root.dataset[EFFECT_DATASET[k]];
  }
}

/** Applies the state and remembers it for this org (and, when asked, as the device's last org). */
export function commitSeasonState(
  env: { storage: WriteStorage; root: SeasonRoot },
  orgId: string,
  state: SeasonState,
  opts: { last?: boolean } = {},
) {
  const season = parseSeason(state.season);
  const effects = effectiveEffects(season, state.effects);
  applySeasonStateToRoot(env.root, { season, effects });
  writeCachedSeason(env.storage, orgId, season);
  writeCachedEffects(env.storage, orgId, effects);
  if (opts.last) writeLastOrg(env.storage, orgId);
}

/**
 * What another tab's write to this org's season or effects entry means for this tab: the fired key's value comes from
 * the event, the other one is re-read from storage. `null` = ignore (other org, `.last`, `mm_*` keys, a cleared
 * storage or a non-local area).
 */
export function seasonStateFromStorageEvent(
  orgId: string,
  e: { key: string | null; newValue: string | null },
  fromLocal: boolean,
  storage: ReadStorage,
): SeasonState | null {
  if (!fromLocal) return null;
  if (e.key === seasonCacheKey(orgId)) {
    const season = parseSeason(e.newValue);
    return { season, effects: effectiveEffects(season, readCachedEffects(storage, orgId)) };
  }
  if (e.key === effectsCacheKey(orgId)) {
    const season = readCachedSeason(storage, orgId);
    return { season, effects: effectiveEffects(season, parseEffectsList(e.newValue)) };
  }
  return null;
}

export const recheckDue = (lastReadAt: number, now: number) =>
  now - lastReadAt >= SEASON_RECHECK_MS;

/** Reads the `/api/org/settings` body: the effective state, `undefined` when the body is unusable. */
export function readOrgSetting(body: unknown): SeasonState | undefined {
  if (typeof body !== "object" || body === null || !("season" in body)) return undefined;
  const b = body as { season: unknown; effects?: unknown };
  return { season: parseSeason(b.season), effects: effectiveEffects(b.season, b.effects) };
}

/**
 * Runs inline before first paint: sets `data-season` from the device cache of the org this account last entered, else
 * of the device's last org. A separate script from the theme one, so a failure here cannot drop `data-theme`. It also
 * sets the effect attributes the cached season defines. It only sets attributes (the server never renders them) and
 * ignores anything that is not a listed key; a failing effects read keeps `data-season`.
 */
export const SEASON_INIT_SCRIPT = `(function(){try{var s=localStorage,U=new RegExp(${JSON.stringify(UUID_RE.source)},"i"),o=null;try{var a=s.getItem(${JSON.stringify(ACCOUNT_ID_KEY)});if(a&&U.test(a)){var v=s.getItem(${JSON.stringify(ORG_ID_KEY_PREFIX)}+a.toLowerCase());if(v&&U.test(v))o=v.toLowerCase()}}catch(e){}if(!o){var l=s.getItem(${JSON.stringify(SEASON_LAST_ORG_KEY)});if(l&&U.test(l))o=l.toLowerCase()}if(!o)return;var x=s.getItem(${JSON.stringify(SEASON_CACHE_PREFIX)}+o);if(x&&${JSON.stringify(SEASONS.map((e) => e.key))}.indexOf(x)>=0){var d=document.documentElement.dataset;d.season=x;try{var f=s.getItem(${JSON.stringify(EFFECTS_CACHE_PREFIX)}+o),m=${JSON.stringify(Object.fromEntries(SEASONS.map((e) => [e.key, e.effects])))}[x]||[],A=${JSON.stringify(EFFECT_DATASET)};if(f){f=f.split(",");for(var i=0;i<f.length;i++)if(m.indexOf(f[i])>=0)d[A[f[i]]]=${JSON.stringify(EFFECT_ATTR_ON)}}}catch(e){}}}catch(e){}})();`;
