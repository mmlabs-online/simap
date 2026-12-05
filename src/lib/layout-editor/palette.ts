import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import type { MapItemDto } from "@/lib/map-items/types";
import { anchorKey, type SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import { PLACEABLE_ENTRIES } from "@/lib/sprites/registry";
import { FIXTURE_GROUPS, spriteInfo } from "@/lib/validate/layout";
import { seatSetOf, toShapeRef } from "./seat-sets";
import type { Tool } from "./place-tool";

export type PaletteEntry = {
  sprite: string;
  /** Catalog name (the key for registry-derived entries). */
  name: string;
  kind: "seat" | "fixture";
  group: string;
  directional: boolean;
  /** A seat-set entry: the set placing it creates seats of. */
  set?: SeatShapeRef;
};

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Seat sprites first, then base fixture keys by group and key; a directional sprite is listed once. */
export function paletteEntries(): PaletteEntry[] {
  const seats: PaletteEntry[] = [];
  for (const { builtinKey: sprite } of LIBRARY_ITEMS.filter((i) => i.kind === "seat")) {
    const info = spriteInfo(sprite);
    if (info) seats.push({ sprite, name: sprite, kind: "seat", ...info });
  }
  const bases = new Set<string>();
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    bases.add(entry.dir !== null ? key.slice(0, -2) : key);
  }
  const fixtures: PaletteEntry[] = [];
  for (const sprite of bases) {
    const info = spriteInfo(sprite);
    if (info && FIXTURE_GROUPS.includes(info.group)) {
      fixtures.push({ sprite, name: sprite, kind: "fixture", ...info });
    }
  }
  fixtures.sort((a, b) => cmp(a.group, b.group) || cmp(a.sprite, b.sprite));
  return [...seats, ...fixtures];
}

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/** The org's "Add items" palette: fixture rows that are not hidden (seats come from `seatSetPalette`), groups and entries by name (D67 1). */
export function catalogPalette(
  items: readonly MapItemDto[],
): { group: string; entries: PaletteEntry[] }[] {
  const groups = new Map<string, MapItemDto[]>();
  for (const i of items) {
    if (i.kind !== "fixture" || i.hidden) continue;
    groups.set(i.group, [...(groups.get(i.group) ?? []), i]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => byName(a, b) || cmp(a, b))
    .map(([group, rows]) => ({
      group,
      entries: rows
        .sort((a, b) => byName(a.name, b.name) || cmp(a.builtinKey, b.builtinKey))
        .map((i) => ({
          sprite: i.builtinKey,
          name: i.name,
          kind: "fixture" as const,
          group: i.group,
          directional: i.directional,
        })),
    }));
}

/** The seat group: one entry per visible set with a valid shape, default first, then by name. Null when empty. */
export function seatSetPalette(
  sets: readonly SeatSetDto[],
  group: string,
): { group: string; entries: PaletteEntry[] } | null {
  const seen = new Set<string>();
  const rows: { set: SeatSetDto; ref: SeatShapeRef }[] = [];
  for (const set of sets) {
    if (set.hidden || seen.has(set.id)) continue;
    const ref = toShapeRef(set);
    if (!ref) continue;
    seen.add(set.id);
    rows.push({ set, ref });
  }
  rows.sort(
    (a, b) =>
      Number(b.set.isDefault) - Number(a.set.isDefault) ||
      byName(a.set.name, b.set.name) ||
      cmp(a.set.id, b.set.id),
  );
  if (rows.length === 0) return null;
  return {
    group,
    entries: rows.map(({ set, ref }) => {
      const sprite = anchorKey(ref);
      return {
        sprite,
        name: set.name,
        kind: "seat" as const,
        group,
        directional: spriteInfo(sprite)?.directional ?? false,
        set: ref,
      };
    }),
  };
}

/** The visible sets a placed seat can switch to: palette order, the seat's own set left out (SIM-112). */
export function switchOptions(
  sets: readonly SeatSetDto[],
  item: { set?: SeatShapeRef },
): { id: string; name: string; mode: SeatSetDto["mode"]; ref: SeatShapeRef }[] {
  // A seat without a set is in the org's default set.
  const own = seatSetOf(item).setId ?? sets.find((s) => s.isDefault)?.id ?? null;
  const byId = new Map(sets.map((s) => [s.id, s]));
  return (seatSetPalette(sets, "")?.entries ?? []).flatMap((e) => {
    const ref = e.set;
    const dto = ref?.setId ? byId.get(ref.setId) : undefined;
    return ref && dto && ref.setId !== own
      ? [{ id: dto.id, name: dto.name, mode: dto.mode, ref }]
      : [];
  });
}

/** The key that tells palette entries apart: `seat:<id>` for a set, the sprite for a fixture. */
export const paletteEntryKey = (e: PaletteEntry): string =>
  e.set ? `seat:${e.set.setId}` : e.sprite;

/** The palette key of an armed tool; null for a tray tool, a Standard tool without a set, or no tool. */
export function toolPaletteKey(tool: Tool | null): string | null {
  if (tool?.kind === "fixture") return tool.sprite;
  if (tool?.kind === "desk" && tool.set) return `seat:${tool.set.setId}`;
  return null;
}
