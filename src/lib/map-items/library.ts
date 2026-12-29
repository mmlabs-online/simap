import { ARENA_KEY } from "@/lib/sprites/arena";
import { KIOSK_KEY } from "@/lib/sprites/kiosk";
import { PLACEABLE_ENTRIES } from "@/lib/sprites/registry";
import { SCENE_TET_BENCH_KEY, SCENE_TET_KEY } from "@/lib/sprites/scene";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { XIDACH_LARGE_KEY, XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import { FIXTURE_GROUPS, footprintOf, spriteInfo } from "@/lib/validate/layout";
import type { MapItemKind } from "./types";

export type LibraryItem = {
  builtinKey: string;
  name: string;
  group: string;
  w: number;
  h: number;
  kind: MapItemKind;
  directional: boolean;
  fixedSize: boolean;
};

const DESK_ITEMS: readonly string[] = ["desk.single"];
/** Fixtures whose size the Admin cannot change (LAY-07 *Sittable items*, *SiLoteri kiosk*, *Pet arena*, GAM-13 *Fixture*, *Tug-of-war machine*, *Decor items*: the Christmas tree; *Tết decor*: mai, đào; *Scene items*: the Tết corner and the Tết bamboo bench). */
const FIXED_SIZE_FIXTURES: readonly string[] = [
  "chair.public",
  KIOSK_KEY,
  ARENA_KEY,
  XIDACH_TABLE_KEY,
  XIDACH_LARGE_KEY,
  TUG_MACHINE_KEY,
  "decor.tet.dao",
  "decor.tet.mai",
  "decor.xmas.tree",
  SCENE_TET_KEY,
  SCENE_TET_BENCH_KEY,
];
const CHAIR_ITEMS: readonly string[] = ["chair.office"];

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The readable default name: the key with `.` and `_` as spaces ("wall t s", "window double"). */
export const mapItemName = (key: string): string => key.replace(/[._]/g, " ");

/** Default names that are not the readable key (LAY-07 *Scene items*). */
const NAMES: Readonly<Record<string, string>> = {
  [SCENE_TET_KEY]: "Tết corner",
  [SCENE_TET_BENCH_KEY]: "Tết bamboo bench",
};

function build(): readonly LibraryItem[] {
  const bases = new Set<string>();
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    bases.add(entry.dir !== null ? key.slice(0, -2) : key);
  }
  const make = (builtinKey: string, kind: MapItemKind): LibraryItem | null => {
    const info = spriteInfo(builtinKey);
    if (!info) return null;
    const [w, h] = footprintOf(builtinKey, 0) ?? [1, 1];
    return {
      builtinKey,
      name: NAMES[builtinKey] ?? mapItemName(builtinKey),
      group: info.group,
      w,
      h,
      kind,
      directional: info.directional,
      fixedSize: kind !== "fixture" || FIXED_SIZE_FIXTURES.includes(builtinKey),
    };
  };
  const pick = (
    keys: Iterable<string>,
    kind: MapItemKind,
    ok: (g: string, d: boolean) => boolean,
  ) => {
    const out: LibraryItem[] = [];
    for (const key of keys) {
      const info = spriteInfo(key);
      if (!info || !ok(info.group, info.directional)) continue;
      const item = make(key, kind);
      if (item) out.push(item);
    }
    return out.sort((a, b) => cmp(a.group, b.group) || cmp(a.builtinKey, b.builtinKey));
  };
  const seats = DESK_ITEMS.map((k) => make(k, "seat")).filter((i): i is LibraryItem => i !== null);
  const fixtures = pick(bases, "fixture", (g) => FIXTURE_GROUPS.includes(g));
  const floors = pick(bases, "floor", (g, d) => g === "floor" && !d);
  const chairs = CHAIR_ITEMS.map((k) => make(k, "chair")).filter(
    (i): i is LibraryItem => i !== null,
  );
  return Object.freeze([...seats, ...fixtures, ...floors, ...chairs]);
}

/** One entry per library item every org's catalog is seeded with (D66.1, LAY-03): desk, fixtures, floors, chair. */
export const LIBRARY_ITEMS: readonly LibraryItem[] = build();

const BY_KEY: ReadonlyMap<string, LibraryItem> = new Map(
  LIBRARY_ITEMS.map((i) => [i.builtinKey, i]),
);

/** The library defaults of a base key, or null when it is not a catalog item. */
export const libraryItem = (key: string): LibraryItem | null => BY_KEY.get(key) ?? null;
