import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILTIN_HAIR_STYLES,
  SEED_COLOURS,
  SEED_HAIR_STYLES,
} from "../../src/lib/character-options/seed";
import { HAIR_STYLE_IDS } from "./metrocity.mjs";

const sql = readFileSync(
  join(import.meta.dirname, "../../db/migrations/20261204180000_character_options.sql"),
  "utf8",
);

describe("character options migration seed", () => {
  it("the migration's colour tuples equal SEED_COLOURS", () => {
    const tuples = [
      ...sql.matchAll(/\(p_org, '(\w+)', '([\w.]+)', '([^']+)', '(#[0-9a-f]{6})', (\d+)\)/g),
    ].map((m) => ({
      kind: m[1],
      builtinKey: m[2],
      name: m[3],
      hex: m[4],
      sort: Number(m[5]),
    }));
    expect(tuples).toEqual(SEED_COLOURS.map((c) => ({ ...c })));
  });

  it("the migration's hair style tuples equal SEED_HAIR_STYLES and BUILTIN_HAIR_STYLES equals HAIR_STYLE_IDS", () => {
    const tuples = [...sql.matchAll(/\(p_org, (\d+), '([^']+)', (\d+)\)/g)].map((m) => ({
      styleKey: Number(m[1]),
      name: m[2],
      sort: Number(m[3]),
    }));
    expect(tuples).toEqual(SEED_HAIR_STYLES.map((s) => ({ ...s })));
    expect([...BUILTIN_HAIR_STYLES]).toEqual(HAIR_STYLE_IDS);
  });
});
