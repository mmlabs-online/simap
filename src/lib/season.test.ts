import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_ID_KEY, ORG_ID_KEY_PREFIX } from "./identity/device-keys";
import {
  commitSeason,
  parseSeason,
  readCachedSeason,
  readLastOrg,
  readSeasonSetting,
  recheckDue,
  SEASON_INIT_SCRIPT,
  EFFECTS_MAX,
  EFFECT_KEYS,
  EFFECT_KEY_RE,
  SEASON_KEY_RE,
  effectiveEffects,
  parseEffects,
  seasonEffects,
  SEASON_LAST_ORG_KEY,
  SEASON_RECHECK_MS,
  seasonCacheKey,
  seasonFromStorageEvent,
  SEASONS,
  writeCachedSeason,
  writeLastOrg,
} from "./season";

describe("season registry", () => {
  it("SEASONS has christmas with an English name; keys unique", () => {
    expect(SEASONS.find((s) => s.key === "christmas")?.name).toBe("Christmas");
    expect(new Set(SEASONS.map((s) => s.key)).size).toBe(SEASONS.length);
  });

  it("every key matches SEASON_KEY_RE", () => {
    for (const s of SEASONS) expect(SEASON_KEY_RE.test(s.key)).toBe(true);
  });

  it("migration check uses SEASON_KEY_RE.source", () => {
    const sql = readFileSync("db/migrations/20261206150000_org_settings.sql", "utf8");
    expect(sql).toContain(`'${SEASON_KEY_RE.source}'`);
  });

  it("parseSeason keeps a listed key and maps everything else to null", () => {
    expect(parseSeason("christmas")).toBe("christmas");
    for (const v of [null, undefined, "", "Christmas", "easter", 5, {}]) {
      expect(parseSeason(v)).toBeNull();
    }
  });
});

const ORG = "0a1b2c3d-1111-4222-8333-444455556666";
const ORG2 = "ffffffff-1111-4222-8333-444455556666";
const ACC = "AAAAAAAA-1111-4222-8333-444455556666";

function mem(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}
const boom = () => {
  throw new Error("blocked");
};
const throwing = { getItem: boom, setItem: boom, removeItem: boom };

describe("season effects", () => {
  it("EFFECT_KEYS are unique and match EFFECT_KEY_RE; every SEASONS[].effects entry is an EFFECT_KEYS member; christmas defines snowfall and season-cursor", () => {
    expect(new Set(EFFECT_KEYS).size).toBe(EFFECT_KEYS.length);
    for (const k of EFFECT_KEYS) expect(EFFECT_KEY_RE.test(k)).toBe(true);
    for (const s of SEASONS) {
      for (const e of s.effects) expect(EFFECT_KEYS as readonly string[]).toContain(e);
    }
    expect(seasonEffects("christmas")).toEqual(["snowfall", "season-cursor"]);
  });

  it("migration check uses EFFECT_KEY_RE (drift guard)", () => {
    const sql = readFileSync("db/migrations/20261207090000_org_settings_effects.sql", "utf8");
    const e = EFFECT_KEY_RE.source.slice(1, -1);
    expect(sql).toContain(`'^\\{(${e}(,${e})*)?\\}$'`);
    expect(sql).toContain(`cardinality(effects) <= ${EFFECTS_MAX}`);
  });

  it("parseEffects: non-array -> []; unknown/non-string dropped; deduped; EFFECT_KEYS order", () => {
    expect(parseEffects(["season-cursor", "snowfall", "snowfall", "x", 1])).toEqual([
      "snowfall",
      "season-cursor",
    ]);
    for (const v of [null, "snowfall", {}]) expect(parseEffects(v)).toEqual([]);
  });

  it("effectiveEffects: listed season ∩ stored, canonical order", () => {
    expect(effectiveEffects("christmas", ["season-cursor"])).toEqual(["season-cursor"]);
    expect(effectiveEffects("christmas", ["season-cursor", "snowfall"])).toEqual([
      "snowfall",
      "season-cursor",
    ]);
  });

  it("effectiveEffects: None, unlisted season, garbage -> []", () => {
    expect(effectiveEffects(null, ["snowfall"])).toEqual([]);
    expect(effectiveEffects("easter", ["snowfall"])).toEqual([]);
    expect(effectiveEffects(undefined, undefined)).toEqual([]);
    expect(effectiveEffects("christmas", "snowfall")).toEqual([]);
  });

  it("seasonEffects: christmas -> both; null -> []", () => {
    expect(seasonEffects("christmas")).toEqual(["snowfall", "season-cursor"]);
    expect(seasonEffects(null)).toEqual([]);
  });
});

describe("season cache helpers", () => {
  it("seasonCacheKey lowercases the org id", () => {
    expect(seasonCacheKey(ORG.toUpperCase())).toBe(`simap.season:${ORG}`);
  });

  it("readCachedSeason / writeCachedSeason round-trip; null removes; unknown reads null; throwing tolerated", () => {
    const st = mem();
    writeCachedSeason(st, ORG, "christmas");
    expect(readCachedSeason(st, ORG)).toBe("christmas");
    writeCachedSeason(st, ORG, null);
    expect(st.map.size).toBe(0);
    st.map.set(seasonCacheKey(ORG), "easter");
    expect(readCachedSeason(st, ORG)).toBeNull();
    expect(readCachedSeason(throwing, ORG)).toBeNull();
    expect(() => writeCachedSeason(throwing, ORG, "christmas")).not.toThrow();
    expect(() => writeCachedSeason(throwing, ORG, null)).not.toThrow();
  });

  it("readLastOrg / writeLastOrg accept only UUIDs (lowercased)", () => {
    const st = mem();
    writeLastOrg(st, "not-a-uuid");
    expect(st.map.size).toBe(0);
    writeLastOrg(st, ORG.toUpperCase());
    expect(st.map.get(SEASON_LAST_ORG_KEY)).toBe(ORG);
    expect(readLastOrg(st)).toBe(ORG);
    st.map.set(SEASON_LAST_ORG_KEY, "junk");
    expect(readLastOrg(st)).toBeNull();
    expect(readLastOrg(throwing)).toBeNull();
    expect(() => writeLastOrg(throwing, ORG)).not.toThrow();
  });

  it("commitSeason sets/removes data-season and the cache, and writes .last when asked", () => {
    const st = mem();
    const root = { dataset: { theme: "dark" } as Record<string, string | undefined> };
    commitSeason({ storage: st, root }, ORG, "christmas");
    expect(root.dataset.season).toBe("christmas");
    expect(st.map.get(seasonCacheKey(ORG))).toBe("christmas");
    expect(st.map.has(SEASON_LAST_ORG_KEY)).toBe(false);
    commitSeason({ storage: st, root }, ORG, "christmas", { last: true });
    expect(st.map.get(SEASON_LAST_ORG_KEY)).toBe(ORG);
    commitSeason({ storage: st, root }, ORG, null);
    expect("season" in root.dataset).toBe(false);
    expect(st.map.has(seasonCacheKey(ORG))).toBe(false);
    expect(root.dataset.theme).toBe("dark");
  });
});

describe("seasonFromStorageEvent", () => {
  const own = seasonCacheKey(ORG);
  it("own org key gives the parsed season (removed -> null)", () => {
    expect(seasonFromStorageEvent(ORG, { key: own, newValue: "christmas" }, true)).toEqual({
      season: "christmas",
    });
    expect(seasonFromStorageEvent(ORG, { key: own, newValue: null }, true)).toEqual({
      season: null,
    });
  });
  it("other org, .last, mm_* keys, null key and non-local area are ignored", () => {
    const ev = (key: string | null) => ({ key, newValue: "christmas" });
    for (const key of [seasonCacheKey(ORG2), SEASON_LAST_ORG_KEY, ACCOUNT_ID_KEY, null]) {
      expect(seasonFromStorageEvent(ORG, ev(key), true)).toBeNull();
    }
    expect(seasonFromStorageEvent(ORG, ev(own), false)).toBeNull();
  });
});

describe("recheckDue / readSeasonSetting", () => {
  it("recheckDue: false before 5 min, true at/after 5 min", () => {
    expect(recheckDue(1000, 1000 + SEASON_RECHECK_MS - 1)).toBe(false);
    expect(recheckDue(1000, 1000 + SEASON_RECHECK_MS)).toBe(true);
  });
  it("readSeasonSetting parses the answer; unusable bodies are ignored", () => {
    expect(readSeasonSetting({ season: "christmas" })).toBe("christmas");
    expect(readSeasonSetting({ season: null })).toBeNull();
    expect(readSeasonSetting({ season: "easter" })).toBeNull();
    for (const v of [null, "x", 5, {}, { other: 1 }]) expect(readSeasonSetting(v)).toBeUndefined();
  });
});

describe("SEASON_INIT_SCRIPT", () => {
  function run(
    store: Record<string, string> | "throw" | "missing",
    prior: Record<string, string> = {},
  ) {
    const doc = { documentElement: { dataset: { ...prior } as Record<string, string> } };
    const ls =
      store === "missing"
        ? undefined
        : { getItem: (k: string) => (store === "throw" ? boom() : (store[k] ?? null)) };
    new Function("localStorage", "document", SEASON_INIT_SCRIPT)(ls, doc);
    return doc.documentElement.dataset;
  }
  const cache = { [seasonCacheKey(ORG)]: "christmas" };

  it("applies the cached season of the account's remembered org", () => {
    const ds = run({
      [ACCOUNT_ID_KEY]: ACC,
      [ORG_ID_KEY_PREFIX + ACC.toLowerCase()]: ORG,
      [SEASON_LAST_ORG_KEY]: ORG2,
      ...cache,
    });
    expect(ds.season).toBe("christmas");
  });

  it("falls back to simap.season.last when no account / no org pointer / malformed ids", () => {
    const last = { [SEASON_LAST_ORG_KEY]: ORG, ...cache };
    expect(run(last).season).toBe("christmas");
    expect(run({ ...last, [ACCOUNT_ID_KEY]: ACC }).season).toBe("christmas");
    expect(run({ ...last, [ACCOUNT_ID_KEY]: "junk" }).season).toBe("christmas");
    expect(
      run({ ...last, [ACCOUNT_ID_KEY]: ACC, [ORG_ID_KEY_PREFIX + ACC.toLowerCase()]: "junk" })
        .season,
    ).toBe("christmas");
  });

  it("leaves dataset.season unset when no org is known, no cache entry, or unknown value", () => {
    expect(run({}).season).toBeUndefined();
    expect(run({ [SEASON_LAST_ORG_KEY]: "junk", ...cache }).season).toBeUndefined();
    expect(run({ [SEASON_LAST_ORG_KEY]: ORG }).season).toBeUndefined();
    expect(
      run({ [SEASON_LAST_ORG_KEY]: ORG, [seasonCacheKey(ORG)]: "easter" }).season,
    ).toBeUndefined();
  });

  it("getItem throws or localStorage is undefined -> no season, no throw", () => {
    expect(run("throw").season).toBeUndefined();
    expect(run("missing").season).toBeUndefined();
  });

  it("does not touch data-theme", () => {
    expect(run({ [SEASON_LAST_ORG_KEY]: ORG, ...cache }, { theme: "dark" }).theme).toBe("dark");
  });
});
