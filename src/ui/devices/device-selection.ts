import type { DeviceDto, PlacementFilter } from "@/lib/devices/types";

/** The selection is stored with the filter it was made under; another filter reads as empty. */
export type SelectionState = { filter: PlacementFilter; ids: ReadonlySet<string> };

export const EMPTY_SELECTION = (filter: PlacementFilter): SelectionState => ({
  filter,
  ids: new Set(),
});

/** The selected ids that are still listed, or none when the filter changed. */
export function visibleSelection(
  state: SelectionState,
  filter: PlacementFilter,
  items: readonly DeviceDto[],
): ReadonlySet<string> {
  if (state.filter !== filter) return new Set();
  return new Set(items.filter((d) => state.ids.has(d.id)).map((d) => d.id));
}

export function toggleOne(
  state: SelectionState,
  filter: PlacementFilter,
  visible: ReadonlySet<string>,
  id: string,
): SelectionState {
  const ids = new Set(visible);
  if (!ids.delete(id)) ids.add(id);
  return { filter, ids };
}

export function headerState(
  visible: ReadonlySet<string>,
  items: readonly DeviceDto[],
): "none" | "some" | "all" {
  if (visible.size === 0) return "none";
  return items.length > 0 && visible.size === items.length ? "all" : "some";
}

/** None or some selected: select every listed device. All selected: clear. */
export function toggleAll(
  state: SelectionState,
  filter: PlacementFilter,
  visible: ReadonlySet<string>,
  items: readonly DeviceDto[],
): SelectionState {
  if (items.length === 0 || headerState(visible, items) === "all") return EMPTY_SELECTION(filter);
  return { filter, ids: new Set(items.map((d) => d.id)) };
}
