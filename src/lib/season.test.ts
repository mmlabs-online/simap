import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_ID_KEY, ORG_ID_KEY_PREFIX } from "./identity/device-keys";
import {
  EFFECTS_CACHE_PREFIX,
  EFFECT_ATTR,
  EFFECT_ATTR_ON,
  EFFECT_DATASET,
  applySeasonStateToRoot,
  commitSeasonState,
  effectsCacheKey,
  parseEffectsList,
  parseSeason,
  readCachedEffects,
  readOrgSetting,
  seasonStateFromStorageEvent,
  writeCachedEffects,
  readCachedSeason,
  readLastOrg,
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
  SEASONS,
  writeCachedSeason,
  writeLastOrg,
} from "./season";

describe("season registry", () => {
  it("SEASONS is christmas then tet, English names (Tết keeps its diacritics); keys unique", () => {
    expect(SEASONS.map((s) => [s.key, s.name])).toEqual([
      ["christmas", "Christmas"],
      ["tet", "Tết (Lunar New Year)"],
    ]);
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
    expect(parseSeason("tet")).toBe("tet");
    for (const v of [null, undefined, "", "Christmas", "Tet", "TET", "tết", "easter", 5, {}]) {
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

  it("tet defines snowfall and season-cursor; effectiveEffects keeps both for tet", () => {
    expect(seasonEffects("tet")).toEqual(["snowfall", "season-cursor"]);
    expect(effectiveEffects("tet", ["season-cursor", "snowfall"])).toEqual([
      "snowfall",
      "season-cursor",
    ]);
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

  it("attribute contract: EFFECT_ATTR snowfall = data-season-snow, season-cursor = data-season-cursor; EFFECT_DATASET is their camelCase dataset name; value is 'on'; every EFFECT_KEYS key mapped", () => {
    expect(EFFECT_ATTR).toEqual({
      snowfall: "data-season-snow",
      "season-cursor": "data-season-cursor",
    });
    expect(EFFECT_DATASET).toEqual({ snowfall: "seasonSnow", "season-cursor": "seasonCursor" });
    expect(EFFECT_ATTR_ON).toBe("on");
    for (const k of EFFECT_KEYS) {
      expect(EFFECT_ATTR[k]).toBeDefined();
      expect(EFFECT_DATASET[k]).toBeDefined();
    }
  });

  it("effectsCacheKey lowercases the org id and differs from seasonCacheKey", () => {
    expect(effectsCacheKey(ORG.toUpperCase())).toBe(`simap.effects:${ORG}`);
    expect(effectsCacheKey(ORG)).not.toBe(seasonCacheKey(ORG));
  });

  it("parseEffectsList: null/'' -> []; 'season-cursor,snowfall,snowfall,x' -> canonical [snowfall, season-cursor]", () => {
    expect(parseEffectsList(null)).toEqual([]);
    expect(parseEffectsList("")).toEqual([]);
    expect(parseEffectsList("season-cursor,snowfall,snowfall,x")).toEqual([
      "snowfall",
      "season-cursor",
    ]);
  });

  it("readCachedEffects / writeCachedEffects round-trip; [] removes the key; unknown keys dropped on read; throwing storage tolerated", () => {
    const st = mem();
    writeCachedEffects(st, ORG, ["snowfall", "season-cursor"]);
    expect(st.map.get(effectsCacheKey(ORG))).toBe("snowfall,season-cursor");
    expect(readCachedEffects(st, ORG)).toEqual(["snowfall", "season-cursor"]);
    writeCachedEffects(st, ORG, []);
    expect(st.map.size).toBe(0);
    st.map.set(effectsCacheKey(ORG), "x,snowfall");
    expect(readCachedEffects(st, ORG)).toEqual(["snowfall"]);
    expect(readCachedEffects(throwing, ORG)).toEqual([]);
    expect(() => writeCachedEffects(throwing, ORG, ["snowfall"])).not.toThrow();
    expect(() => writeCachedEffects(throwing, ORG, [])).not.toThrow();
  });

  it("applySeasonStateToRoot: effect attributes only with a listed season that defines them; null season removes all; data-theme untouched", () => {
    const root = { dataset: { theme: "dark" } as Record<string, string | undefined> };
    applySeasonStateToRoot(root, { season: null, effects: ["snowfall"] });
    expect("season" in root.dataset).toBe(false);
    expect("seasonSnow" in root.dataset).toBe(false);
    applySeasonStateToRoot(root, { season: "christmas", effects: ["snowfall"] });
    expect(root.dataset.season).toBe("christmas");
    expect(root.dataset.seasonSnow).toBe("on");
    expect("seasonCursor" in root.dataset).toBe(false);
    applySeasonStateToRoot(root, { season: "christmas", effects: [] });
    expect("seasonSnow" in root.dataset).toBe(false);
    applySeasonStateToRoot(root, { season: "christmas", effects: ["snowfall", "season-cursor"] });
    applySeasonStateToRoot(root, { season: null, effects: ["snowfall", "season-cursor"] });
    expect(root.dataset).toEqual({ theme: "dark" });
  });

  it("commitSeasonState writes the effective effects, leaves simap.season:<org> as the bare key, writes .last when asked", () => {
    const st = mem();
    const root = { dataset: { theme: "dark" } as Record<string, string | undefined> };
    const both = { season: "christmas", effects: ["season-cursor", "snowfall"] } as const;
    commitSeasonState({ storage: st, root }, ORG, { ...both, effects: [...both.effects] });
    expect(root.dataset.season).toBe("christmas");
    expect(st.map.get(seasonCacheKey(ORG))).toBe("christmas");
    expect(st.map.get(effectsCacheKey(ORG))).toBe("snowfall,season-cursor");
    expect(st.map.has(SEASON_LAST_ORG_KEY)).toBe(false);
    commitSeasonState(
      { storage: st, root },
      ORG,
      { season: "christmas", effects: [] },
      { last: true },
    );
    expect(st.map.get(SEASON_LAST_ORG_KEY)).toBe(ORG);
    expect(st.map.has(effectsCacheKey(ORG))).toBe(false);
    commitSeasonState({ storage: st, root }, ORG, { season: null, effects: ["snowfall"] });
    expect("season" in root.dataset).toBe(false);
    expect(st.map.has(seasonCacheKey(ORG))).toBe(false);
    expect(st.map.has(effectsCacheKey(ORG))).toBe(false);
    expect(root.dataset.theme).toBe("dark");
  });

  it("commitSeasonState for another org replaces or removes the attributes", () => {
    const st = mem();
    const root = { dataset: {} as Record<string, string | undefined> };
    const env = { storage: st, root };
    commitSeasonState(env, ORG, { season: "christmas", effects: ["snowfall", "season-cursor"] });
    expect(root.dataset.seasonSnow).toBe("on");
    expect(root.dataset.seasonCursor).toBe("on");
    commitSeasonState(env, ORG2, { season: "christmas", effects: [] });
    expect(root.dataset).toEqual({ season: "christmas" });
    commitSeasonState(env, "eeeeeeee-1111-4222-8333-444455556666", { season: null, effects: [] });
    expect(root.dataset).toEqual({});
  });
});

describe("seasonStateFromStorageEvent", () => {
  const own = seasonCacheKey(ORG);
  const fx = effectsCacheKey(ORG);
  it("season key uses newValue + cached effects; effects key uses newValue + cached season; other org, .last, null key, non-local -> null", () => {
    const st = mem();
    st.map.set(fx, "snowfall");
    expect(seasonStateFromStorageEvent(ORG, { key: own, newValue: "christmas" }, true, st)).toEqual(
      {
        season: "christmas",
        effects: ["snowfall"],
      },
    );
    expect(seasonStateFromStorageEvent(ORG, { key: own, newValue: null }, true, st)).toEqual({
      season: null,
      effects: [],
    });
    st.map.set(own, "christmas");
    expect(
      seasonStateFromStorageEvent(ORG, { key: fx, newValue: "season-cursor,snowfall" }, true, st),
    ).toEqual({ season: "christmas", effects: ["snowfall", "season-cursor"] });
    st.map.delete(own);
    expect(seasonStateFromStorageEvent(ORG, { key: fx, newValue: "snowfall" }, true, st)).toEqual({
      season: null,
      effects: [],
    });
    const ev = (key: string | null) => ({ key, newValue: "christmas" });
    for (const key of [
      seasonCacheKey(ORG2),
      effectsCacheKey(ORG2),
      SEASON_LAST_ORG_KEY,
      ACCOUNT_ID_KEY,
      null,
    ]) {
      expect(seasonStateFromStorageEvent(ORG, ev(key), true, st)).toBeNull();
    }
    expect(seasonStateFromStorageEvent(ORG, ev(own), false, st)).toBeNull();
    expect(seasonStateFromStorageEvent(ORG, ev(fx), false, st)).toBeNull();
  });
});

describe("recheckDue / readOrgSetting", () => {
  it("recheckDue: false before 5 min, true at/after 5 min", () => {
    expect(recheckDue(1000, 1000 + SEASON_RECHECK_MS - 1)).toBe(false);
    expect(recheckDue(1000, 1000 + SEASON_RECHECK_MS)).toBe(true);
  });
  it("readOrgSetting: {season, effects} -> effective state; missing effects -> []; unusable bodies -> undefined", () => {
    expect(
      readOrgSetting({ season: "christmas", effects: ["season-cursor", "snowfall", "x"] }),
    ).toEqual({
      season: "christmas",
      effects: ["snowfall", "season-cursor"],
    });
    expect(readOrgSetting({ season: "christmas" })).toEqual({ season: "christmas", effects: [] });
    expect(readOrgSetting({ season: null, effects: ["snowfall"] })).toEqual({
      season: null,
      effects: [],
    });
    expect(readOrgSetting({ season: "easter" })).toEqual({ season: null, effects: [] });
    for (const v of [null, "x", 5, {}, { other: 1 }]) expect(readOrgSetting(v)).toBeUndefined();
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

  it("lists tet and its effects: a cached tet applies data-season and both effect attributes", () => {
    expect(SEASON_INIT_SCRIPT).toContain('"tet"');
    const ds = run({
      [SEASON_LAST_ORG_KEY]: ORG,
      [seasonCacheKey(ORG)]: "tet",
      [effectsCacheKey(ORG)]: "snowfall,season-cursor",
    });
    expect(ds).toEqual({ season: "tet", seasonSnow: "on", seasonCursor: "on" });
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

  describe("effects", () => {
    const last: Record<string, string> = { [SEASON_LAST_ORG_KEY]: ORG, ...cache };
    const fx = effectsCacheKey(ORG);
    it("sets data-season-snow / data-season-cursor = on from simap.effects:<org> (account org, then .last)", () => {
      expect(EFFECTS_CACHE_PREFIX).toBe("simap.effects:");
      const both = { ...last, [fx]: "snowfall,season-cursor" };
      const viaLast = run(both);
      expect(viaLast.seasonSnow).toBe("on");
      expect(viaLast.seasonCursor).toBe("on");
      const viaAccount = run({
        [ACCOUNT_ID_KEY]: ACC,
        [ORG_ID_KEY_PREFIX + ACC.toLowerCase()]: ORG,
        ...cache,
        [fx]: "snowfall",
      });
      expect(viaAccount.seasonSnow).toBe("on");
      expect(viaAccount.seasonCursor).toBeUndefined();
    });
    it("no effects entry, empty entry, unknown keys, or a season lacking the effect -> no effect attribute", () => {
      for (const v of [undefined, "", "x", "__proto__,constructor", "toString"]) {
        const ds = run(v === undefined ? last : { ...last, [fx]: v });
        expect(ds.season).toBe("christmas");
        expect(ds.seasonSnow).toBeUndefined();
        expect(ds.seasonCursor).toBeUndefined();
      }
    });
    it("effects entry with no/unlisted season sets nothing", () => {
      expect(run({ [SEASON_LAST_ORG_KEY]: ORG, [fx]: "snowfall" })).toEqual({});
      expect(
        run({ [SEASON_LAST_ORG_KEY]: ORG, [seasonCacheKey(ORG)]: "easter", [fx]: "snowfall" }),
      ).toEqual({});
    });
    it("effects key getItem throws -> data-season still set, no effect attribute, no throw", () => {
      const doc = { documentElement: { dataset: {} as Record<string, string> } };
      const ls = {
        getItem: (k: string) => (k.startsWith("simap.effects:") ? boom() : (last[k] ?? null)),
      };
      new Function("localStorage", "document", SEASON_INIT_SCRIPT)(ls, doc);
      expect(doc.documentElement.dataset).toEqual({ season: "christmas" });
    });
  });
});
