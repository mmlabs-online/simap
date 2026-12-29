import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TUG_MAX_EVENTS } from "@/lib/tug/rules";
import { newDeck } from "@/lib/xidach/rules";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { KIOSK_KEY } from "@/lib/sprites/kiosk";
import { MAP_ITEM_LIMITS } from "@/lib/map-items/types";
import { DRIVE_ID_RE } from "@/server/drive/config";
import { KIOSK_UNIQUE_INDEX } from "@/server/layout/pg-error";

vi.mock("server-only", () => ({}));

const dir = path.resolve(process.cwd(), "db/migrations");
const sql = readFileSync(path.join(dir, "20261125200000_map_items.sql"), "utf8");
/** The newest migration that (re)defines map_items_seed is the body new orgs get. */
const latestSeed = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(dir, f), "utf8"))
  .filter((s) => /function map_items_seed/.test(s))
  .pop()!;
const backfill = readFileSync(path.join(dir, "20261126120000_map_items_new_builtin.sql"), "utf8");
const backfill135 = readFileSync(
  path.join(dir, "20261206120000_map_items_more_floors.sql"),
  "utf8",
);

const backfill026 = readFileSync(
  path.join(dir, "20261207150000_map_items_chair_public.sql"),
  "utf8",
);

const backfill153 = readFileSync(path.join(dir, "20261208170000_music.sql"), "utf8");

const backfill167 = readFileSync(path.join(dir, "20261209140000_map_items_decor.sql"), "utf8");

/** The five decor keys SIM-178 added; frozen here because keys are permanent once released. */
const backfill250 = readFileSync(path.join(dir, "20261217200100_map_items_xmas.sql"), "utf8");
const backfill255 = readFileSync(path.join(dir, "20261223110000_map_items_tet.sql"), "utf8");
const backfill2551 = readFileSync(path.join(dir, "20261223130000_map_items_tet_more.sql"), "utf8");
const backfill260 = readFileSync(path.join(dir, "20261223120000_pet_battles.sql"), "utf8");
const xidach = readFileSync(path.join(dir, "20261229100000_xidach.sql"), "utf8");
const tug = readFileSync(path.join(dir, "20261229110000_tug.sql"), "utf8");
const sceneTet = readFileSync(path.join(dir, "20261229120000_map_items_scene_tet.sql"), "utf8");
const sceneBench = readFileSync(
  path.join(dir, "20261229130000_map_items_scene_tet_bench.sql"),
  "utf8",
);
const xidachLarge = readFileSync(
  path.join(dir, "20261229140000_map_items_xidach_large.sql"),
  "utf8",
);
// Frozen: the six SIM-255 decor keys, in LIBRARY_ITEMS order.
const SIM_255_KEYS = [
  "decor.tet.dao",
  "decor.tet.goat",
  "decor.tet.mai",
  "decor.tet.mam",
  "decor.tet.phao",
  "decor.tet.quat",
];
const SIM_255_1_KEYS = [
  "decor.tet.banhchung",
  "decor.tet.caudoi",
  "decor.tet.lantern",
  "floor.tet.blossom",
  "floor.tet.red",
];
// Frozen: the four SIM-250 decor keys, in LIBRARY_ITEMS order.
const SIM_250_KEYS = [
  "decor.xmas.santa",
  "decor.xmas.snowman",
  "decor.xmas.snowqueen",
  "decor.xmas.tree",
];
const SIM_167_KEYS = ["counter.coffee", "picture.wall", "plant.cactus", "plant.tall", "rug"];

/** The 18 floors SIM-135 added; frozen here because keys are permanent once released. */
const SIM_135_KEYS = [
  "floor.grey",
  "floor.mint",
  "floor.newyear.confetti",
  "floor.newyear.frost2027",
  "floor.newyear.gold2027",
  "floor.newyear.night",
  "floor.peach",
  "floor.sand",
  "floor.sky",
  "floor.winter.frost",
  "floor.xmas.candycane",
  "floor.xmas.gingerbread",
  "floor.xmas.gingerbread.house",
  "floor.xmas.holly",
  "floor.xmas.holly.sparse",
  "floor.xmas.pine",
  "floor.xmas.plaid",
  "floor.xmas.snow",
];
const backfillRows = (text: string) =>
  [...text.matchAll(/\('([a-z0-9.]+)', '([^']+)', '([^']+)', (\d+), (\d+)\)/g)].map((m) => ({
    builtinKey: m[1],
    name: m[2],
    group: m[3],
    w: Number(m[4]),
    h: Number(m[5]),
  }));

const seedRows = (text: string) =>
  [...text.matchAll(/\(p_org, '([^']+)', '([^']+)', '([^']+)', (\d+), (\d+)\)/g)].map((m) => ({
    builtinKey: m[1],
    name: m[2],
    group: m[3],
    w: Number(m[4]),
    h: Number(m[5]),
  }));
const backfill214 = readFileSync(path.join(dir, "20261216110000_lottery_schema.sql"), "utf8");
const backfill224 = readFileSync(path.join(dir, "20261217100000_lottery_kiosk_wide.sql"), "utf8");

const libraryRows = LIBRARY_ITEMS.map((i) => ({
  builtinKey: i.builtinKey,
  name: i.name,
  group: i.group,
  w: i.w,
  h: i.h,
}));

describe("map_items migration equals the TS constants", () => {
  it("name/group/size limits and Drive id regex equal the TS constants", () => {
    expect(sql).toContain(`char_length(name) <= ${MAP_ITEM_LIMITS.name}`);
    expect(sql).toContain(`char_length(group_name) <= ${MAP_ITEM_LIMITS.group}`);
    expect(sql).toContain(
      `w between ${MAP_ITEM_LIMITS.sizeMin} and ${MAP_ITEM_LIMITS.sizeMax} and h between ${MAP_ITEM_LIMITS.sizeMin} and ${MAP_ITEM_LIMITS.sizeMax}`,
    );
    expect(sql).toContain(`'${DRIVE_ID_RE.source}'`);
  });

  it("the first migration seed lists the original rows and the latest map_items_seed equals LIBRARY_ITEMS", () => {
    expect(seedRows(sql)).toHaveLength(53);
    expect(seedRows(latestSeed)).toEqual(libraryRows);
  });

  it("the SIM-214 backfill row is frozen as kiosk.lottery 1 x 1; the SIM-224 seed row equals the LIBRARY_ITEMS row (2 x 1)", () => {
    expect(backfillRows(backfill214)).toEqual([
      { builtinKey: KIOSK_KEY, name: "kiosk lottery", group: "games", w: 1, h: 1 },
    ]);
    expect(seedRows(backfill224).filter((r) => r.builtinKey === KIOSK_KEY)).toEqual(
      libraryRows.filter((r) => r.builtinKey === KIOSK_KEY),
    );
  });

  it("the kiosk unique index in the SIM-214 migration matches KIOSK_KEY and KIOSK_UNIQUE_INDEX", () => {
    expect(backfill214).toContain(
      `create unique index ${KIOSK_UNIQUE_INDEX} on layout_fixtures (org_id) where sprite_key = '${KIOSK_KEY}'`,
    );
  });

  it("the SIM-042 backfill rows equal LIBRARY_ITEMS minus the first migration's seed and minus the SIM-135, SIM-178 and GAME-026, SIM-153, SIM-214, SIM-260, SIM-280, SIM-290, SIM-297, SIM-300 and SIM-302 keys", () => {
    const first = new Set(seedRows(sql).map((r) => r.builtinKey));
    const later = new Set([
      ...SIM_135_KEYS,
      ...SIM_167_KEYS,
      "chair.public",
      "jukebox",
      "kiosk.lottery",
      "arena.pet",
      "table.xidach",
      "table.xidach.large",
      "machine.tug",
      "scene.tet",
      "scene.tet.bench",
      ...SIM_250_KEYS,
      ...SIM_255_KEYS,
      ...SIM_255_1_KEYS,
    ]);
    expect(backfillRows(backfill)).toEqual(
      libraryRows.filter((r) => !first.has(r.builtinKey) && !later.has(r.builtinKey)),
    );
  });

  it("the SIM-135 backfill rows equal the 18 SIM-135 LIBRARY_ITEMS rows, in order", () => {
    expect(SIM_135_KEYS).toHaveLength(18);
    expect(backfillRows(backfill135)).toEqual(
      libraryRows.filter((r) => SIM_135_KEYS.includes(r.builtinKey)),
    );
  });

  it("the GAME-026 backfill row equals the chair.public LIBRARY_ITEMS row", () => {
    expect(backfillRows(backfill026)).toEqual(
      libraryRows.filter((r) => r.builtinKey === "chair.public"),
    );
  });

  it("the SIM-153 backfill row equals the jukebox LIBRARY_ITEMS row", () => {
    expect(backfillRows(backfill153)).toEqual(
      libraryRows.filter((r) => r.builtinKey === "jukebox"),
    );
  });

  it("the SIM-250 backfill rows equal the four SIM-250 LIBRARY_ITEMS rows, in order", () => {
    expect(backfillRows(backfill250.slice(backfill250.indexOf("-- 2.")))).toEqual(
      libraryRows.filter((r) => SIM_250_KEYS.includes(r.builtinKey)),
    );
    expect(
      backfillRows(backfill250.slice(backfill250.indexOf("-- 2."))).map((r) => r.builtinKey),
    ).toEqual(SIM_250_KEYS);
  });

  it("the SIM-302 backfill row equals the table.xidach.large LIBRARY_ITEMS row (7 x 5)", () => {
    expect(backfillRows(xidachLarge.slice(xidachLarge.indexOf("-- 3.")))).toEqual(
      libraryRows.filter((r) => r.builtinKey === "table.xidach.large"),
    );
  });

  it("the SIM-302 size check names the large key and keeps the TS limits for every other item", () => {
    const { sizeMin, sizeMax } = MAP_ITEM_LIMITS;
    expect(xidachLarge).toContain("when builtin_key = 'table.xidach.large' then w = 7 and h = 5");
    expect(xidachLarge).toContain(
      `else w between ${sizeMin} and ${sizeMax} and h between ${sizeMin} and ${sizeMax} end`,
    );
  });

  it("the SIM-300 backfill row equals the scene.tet.bench LIBRARY_ITEMS row", () => {
    expect(backfillRows(sceneBench.slice(sceneBench.indexOf("-- 2.")))).toEqual(
      libraryRows.filter((r) => r.builtinKey === "scene.tet.bench"),
    );
  });

  it("the SIM-297 backfill row equals the scene.tet LIBRARY_ITEMS row", () => {
    expect(backfillRows(sceneTet.slice(sceneTet.indexOf("-- 2.")))).toEqual(
      libraryRows.filter((r) => r.builtinKey === "scene.tet"),
    );
  });

  it("the SIM-255 backfill rows equal the six SIM-255 LIBRARY_ITEMS rows, in order", () => {
    const rows = backfillRows(backfill255.slice(backfill255.indexOf("-- 2.")));
    expect(rows).toEqual(libraryRows.filter((r) => SIM_255_KEYS.includes(r.builtinKey)));
    expect(rows.map((r) => r.builtinKey)).toEqual(SIM_255_KEYS);
  });

  it("the SIM-255.1 backfill rows equal the five LIBRARY_ITEMS rows, in order", () => {
    const rows = backfillRows(backfill2551.slice(backfill2551.indexOf("-- 2.")));
    expect(rows).toEqual(libraryRows.filter((r) => SIM_255_1_KEYS.includes(r.builtinKey)));
    expect(rows.map((r) => r.builtinKey)).toEqual(SIM_255_1_KEYS);
  });

  it("the SIM-260 backfill row equals the arena.pet LIBRARY_ITEMS row", () => {
    const rows = backfillRows(backfill260.slice(backfill260.indexOf("-- 6.")));
    expect(rows).toEqual(libraryRows.filter((r) => r.builtinKey === "arena.pet"));
    expect(rows).toHaveLength(1);
  });

  it("the SIM-280 backfill row equals the table.xidach LIBRARY_ITEMS row", () => {
    const rows = backfillRows(xidach.slice(xidach.indexOf("-- 6.")));
    expect(rows).toEqual(libraryRows.filter((r) => r.builtinKey === "table.xidach"));
    expect(rows).toHaveLength(1);
  });

  it("the SIM-290 backfill row equals the machine.tug LIBRARY_ITEMS row", () => {
    const rows = backfillRows(tug.slice(tug.indexOf("-- 4.")));
    expect(rows).toEqual(libraryRows.filter((r) => r.builtinKey === "machine.tug"));
    expect(rows).toHaveLength(1);
  });

  it("the input limit in the SIM-290 migration equals TUG_MAX_EVENTS", () => {
    expect(tug).toContain(`cardinality(input) <= ${TUG_MAX_EVENTS} `);
  });

  it("both 52-card literals in the SIM-280 migration are the full deck", () => {
    const literals = [...xidach.matchAll(/'\{([^}]+)\}'::text\[\]/g)].map((m) => m[1]!.split(","));
    expect(literals).toEqual([newDeck(), newDeck()]);
  });

  it("the SIM-178 backfill rows equal the five SIM-178 LIBRARY_ITEMS rows, in order", () => {
    expect(SIM_167_KEYS).toHaveLength(5);
    expect(backfillRows(backfill167)).toEqual(
      libraryRows.filter((r) => SIM_167_KEYS.includes(r.builtinKey)),
    );
  });
});
