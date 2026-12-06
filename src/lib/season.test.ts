import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSeason, SEASON_KEY_RE, SEASONS } from "./season";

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
