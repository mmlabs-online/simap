import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import type { MapItemDto } from "@/lib/map-items/types";
import { anchorKey, type SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetArtDto, SeatSetArtRole, SeatSetDto } from "@/lib/seat-sets/types";
import {
  imageFits,
  setImageId,
  type ItemImageSize,
  type SetArtEntry,
} from "@/lib/sprites/item-art";
import { PLACEABLE_ENTRIES } from "@/lib/sprites/registry";
import { FIXTURE_GROUPS, spriteInfo } from "@/lib/validate/layout";
import { seatSetOf, toShapeRef } from "./seat-sets";
import type { Tool } from "./place-tool";
import { OFFERED_XIDACH_TABLE, retiredXidachTable } from "@/lib/sprites/xidach";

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

/** The org's "Add items" palette: fixture rows that are not hidden (seats come from `seatSetPalette`), groups and entries by name (D67 1). Only the offered xì dách table is listed (GAM-13). */
export function catalogPalette(
  items: readonly MapItemDto[],
  offered: string = OFFERED_XIDACH_TABLE,
): { group: string; entries: PaletteEntry[] }[] {
  const retired = retiredXidachTable(offered);
  const groups = new Map<string, MapItemDto[]>();
  for (const i of items) {
    if (i.kind !== "fixture" || i.hidden || i.builtinKey === retired) continue;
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

const SWATCH_ROLES: { role: SeatSetArtRole; kind: "seat" | "chair"; box: [number, number] }[] = [
  { role: "desk", kind: "seat", box: [2, 1] },
  { role: "chair", kind: "chair", box: [1, 1] },
];
const roleUsed = (ref: SeatShapeRef, role: SeatSetArtRole) =>
  role === "desk" ? ref.mode !== "chair" : ref.mode !== "desk";

/** The set's own `s` image for the palette swatch of a role, when the set uses the role and the decoded image fits. */
export function seatSetSwatch(
  ref: SeatShapeRef,
  art: SeatSetArtDto | undefined,
  role: SeatSetArtRole,
  size: (id: string, version: number) => ItemImageSize | null,
): { id: string; version: number } | null {
  const img = art?.[role].s;
  const spec = SWATCH_ROLES.find((r) => r.role === role)!;
  if (!ref.setId || !img?.hasImage || !roleUsed(ref, role)) return null;
  const id = setImageId(ref.setId, role, "s");
  const px = size(id, img.imageVersion);
  return px && imageFits({ kind: spec.kind === "seat" ? "seat" : "chair" }, spec.box, px)
    ? { id, version: img.imageVersion }
    : null;
}

/** The `s` images of the used roles of the visible sets with art: what the palette swatches need loaded. */
export function seatSetSwatchEntries(sets: readonly SeatSetDto[]): SetArtEntry[] {
  const out: SetArtEntry[] = [];
  for (const set of sets) {
    const ref = set.hidden ? null : toShapeRef(set);
    if (!ref || !set.art) continue;
    for (const { role } of SWATCH_ROLES) {
      const img = set.art[role].s;
      if (img.hasImage && roleUsed(ref, role)) {
        out.push({
          id: setImageId(set.id, role, "s"),
          setId: set.id,
          role,
          dir: "s",
          hasImage: true,
          imageVersion: img.imageVersion,
        });
      }
    }
  }
  return out;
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

/**
 * The editor's palette groups (LAY-02, OQ-280): the seat group first, then the catalog fixtures. A lobby has no seats,
 * so its palette leaves the seat group out.
 */
export function editorPaletteGroups(input: {
  seatGroup: { group: string; entries: PaletteEntry[] } | null;
  catalog: { group: string; entries: PaletteEntry[] }[];
  lobby: boolean;
}): { group: string; entries: PaletteEntry[] }[] {
  return [...(input.seatGroup && !input.lobby ? [input.seatGroup] : []), ...input.catalog];
}
