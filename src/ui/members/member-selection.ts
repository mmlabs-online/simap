import type { MemberDto } from "@/lib/members/types";
import { BULK_GRANT_MAX_IDS } from "@/lib/points/bulk-grant";
import { canGrantTo } from "../points/grant-form";

/** Ticked member ids with the display name taken when they were ticked (for the result list and hidden ticks). */
export type Selection = { ids: ReadonlyMap<string, string> };

export const EMPTY_SELECTION: Selection = { ids: new Map() };

/** A row can be ticked when a grant would go to it and it is not the granting Admin's own row. */
export const isSelectable = (m: MemberDto, selfId: string | null): boolean =>
  canGrantTo(m) && m.id !== selfId;

export const atCap = (sel: Selection): boolean => sel.ids.size >= BULK_GRANT_MAX_IDS;

export function toggleOne(sel: Selection, m: MemberDto, selfId: string | null): Selection {
  if (!isSelectable(m, selfId)) return sel;
  const ids = new Map(sel.ids);
  if (ids.delete(m.id)) return { ids };
  if (atCap(sel)) return sel;
  ids.set(m.id, m.displayName);
  return { ids };
}

const selectableRows = (items: readonly MemberDto[], selfId: string | null) =>
  items.filter((m) => isSelectable(m, selfId));

/** Over the loaded selectable rows only. */
export function headerState(
  sel: Selection,
  items: readonly MemberDto[],
  selfId: string | null,
): "none" | "some" | "all" {
  const rows = selectableRows(items, selfId);
  const ticked = rows.filter((m) => sel.ids.has(m.id)).length;
  if (ticked === 0) return "none";
  return ticked === rows.length ? "all" : "some";
}

/** All loaded selectable rows ticked: untick them. Otherwise tick them, up to the cap. Other ticks are left alone. */
export function toggleLoaded(
  sel: Selection,
  items: readonly MemberDto[],
  selfId: string | null,
): Selection {
  const rows = selectableRows(items, selfId);
  if (rows.length === 0) return sel;
  const ids = new Map(sel.ids);
  if (headerState(sel, items, selfId) === "all") {
    for (const m of rows) ids.delete(m.id);
    return { ids };
  }
  for (const m of rows) {
    if (ids.size >= BULK_GRANT_MAX_IDS) break;
    if (!ids.has(m.id)) ids.set(m.id, m.displayName);
  }
  return { ids };
}

/** A new query keeps every tick; a reload of the same query keeps only ids that are loaded and still selectable. */
export function reconcile(
  sel: Selection,
  items: readonly MemberDto[],
  selfId: string | null,
  queryChanged: boolean,
): Selection {
  if (queryChanged || sel.ids.size === 0) return sel;
  const ids = new Map<string, string>();
  for (const m of items)
    if (sel.ids.has(m.id) && isSelectable(m, selfId)) ids.set(m.id, m.displayName);
  return { ids };
}

/** Ticks that are not in the loaded list. */
export function hiddenCount(sel: Selection, items: readonly MemberDto[]): number {
  const loaded = new Set(items.map((m) => m.id));
  let n = 0;
  for (const id of sel.ids.keys()) if (!loaded.has(id)) n++;
  return n;
}
