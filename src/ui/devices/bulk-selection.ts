export type SelectionState = { ids: ReadonlySet<string> };

export const EMPTY_SELECTION: SelectionState = { ids: new Set() };

export type SelectionAction =
  | { type: "toggle"; id: string }
  | { type: "toggleAll"; visibleIds: readonly string[] }
  | { type: "clear" }
  | { type: "filterChanged" }
  | { type: "prune"; presentIds: readonly string[] };

/** Selection of device ids on the Devices page (DEV-14). Pure. */
export function selectionReducer(state: SelectionState, action: SelectionAction): SelectionState {
  switch (action.type) {
    case "toggle": {
      const ids = new Set(state.ids);
      if (!ids.delete(action.id)) ids.add(action.id);
      return { ids };
    }
    case "toggleAll":
      return headerState(state.ids, action.visibleIds) === "all"
        ? EMPTY_SELECTION
        : { ids: new Set(action.visibleIds) };
    case "clear":
    case "filterChanged":
      return state.ids.size === 0 ? state : EMPTY_SELECTION;
    case "prune": {
      const present = new Set(action.presentIds);
      const kept = [...state.ids].filter((id) => present.has(id));
      return kept.length === state.ids.size ? state : { ids: new Set(kept) };
    }
  }
}

export const toggle = (id: string): SelectionAction => ({ type: "toggle", id });
export const toggleAll = (visibleIds: readonly string[]): SelectionAction => ({
  type: "toggleAll",
  visibleIds,
});
export const clear = (): SelectionAction => ({ type: "clear" });
export const filterChanged = (): SelectionAction => ({ type: "filterChanged" });
export const prune = (presentIds: readonly string[]): SelectionAction => ({
  type: "prune",
  presentIds,
});

export function headerState(
  ids: ReadonlySet<string>,
  visibleIds: readonly string[],
): "none" | "some" | "all" {
  const n = visibleIds.filter((id) => ids.has(id)).length;
  return n === 0 ? "none" : n === visibleIds.length ? "all" : "some";
}

/** Selected ids in list order; never an id that is not in the list. */
export function selectedIds(ids: ReadonlySet<string>, visibleIds: readonly string[]): string[] {
  return visibleIds.filter((id) => ids.has(id));
}
