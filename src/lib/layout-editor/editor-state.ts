import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { LayoutItem, LayoutSaveValue, SeatDevice } from "@/lib/sprites/layout";
import { catalogSpecs, registrySpecs, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { MapView } from "@/lib/sprites/map-view";
import { LAYOUT_LIMITS, validateLayoutSaveSpec, type LayoutRuleCode } from "@/lib/validate/layout";
import {
  currentFloor,
  deleteItems,
  draftFromLayout,
  moveItems,
  resizeRoom,
  rotateItems,
  setFloor,
  switchSeatSet,
  withoutDeskFixtures,
} from "./draft";
import { canUndo, commit, replacePresent, startHistory, undo, type History } from "./history";
import { nextTool, reconcileTool, sameTool, tryPlace, type Tool } from "./place-tool";
import { buildSavePayload, isDirty, planSave, withPlaceholderSeatIds } from "./save-plan";
import { saveErrorKind } from "./save-errors";
import type { SaveDetail, SaveProgress } from "./save-run";
import { draftShapes, hiddenNewSeatSets, seatSetOf, toShapeRef } from "./seat-sets";
import type { Draft, OpResult } from "./types";

export type EditorNotice =
  | {
      kind: "refused";
      code: LayoutRuleCode | "fixture_limit" | "seat_limit" | "resize_cut";
    }
  | {
      kind: "done";
      what:
        | "moved"
        | "rotated"
        | "deleted"
        | "undone"
        | "saved"
        | "placed"
        | "resized"
        | "floored"
        | "switched"
        | "ai_draft";
    }
  | { kind: "cleaned"; count: number };

export type EditorState = {
  history: History;
  baseline: Draft;
  baseVersion: number;
  readOnly: boolean;
  /** Devices drawn on the desks; never edited or saved. */
  seatDevices: Record<string, SeatDevice[]>;
  /** Catalog rows the layout references (hidden ones included). */
  layoutItems: LayoutItem[];
  /** The palette's catalog rows (not part of the undo history). */
  palette: MapItemDto[];
  /** The org's seat sets, hidden ones included (not part of the undo history). */
  seatSets: SeatSetDto[];
  /** Item specs for every check: layout rows first, then the palette, then the registry. */
  specs: ItemSpecLookup;
  selection: string[];
  /** Selection signature of the running arrow-key run (one undo step), else null. */
  nudge: string | null;
  tool: Tool | null;
  notice: EditorNotice | null;
  save: { status: "idle" | "saving" } | { status: "error"; code: string; detail?: SaveDetail };
};

export type EditorAction =
  | { type: "select"; key: string; additive: boolean }
  | { type: "selectNone" }
  | { type: "selectMany"; keys: string[]; additive: boolean }
  | { type: "nudge"; dx: number; dy: number }
  | { type: "move"; dx: number; dy: number }
  | { type: "rotate" }
  | { type: "switchSet"; setId: string }
  | { type: "delete" }
  | { type: "arm"; tool: Tool }
  | { type: "disarm" }
  | { type: "place"; x: number; y: number }
  | { type: "resize"; w: number; h: number }
  | { type: "floor"; sprite: string }
  | { type: "catalog"; items: MapItemDto[] }
  | { type: "seatSets"; sets: SeatSetDto[] }
  | { type: "undo" }
  /** SIM-119.5: the saved AI size as the new baseline (built with `rebasedToSize`); history starts fresh. */
  | { type: "aiResized"; draft: Draft; version: number }
  /** SIM-119.5: a generated draft (D110); `replace` swaps the previous AI draft, so one undo returns to the pre-AI layout. */
  | { type: "aiDraft"; draft: Draft; replace: boolean }
  | { type: "saveStart" }
  | { type: "saveDone"; view: MapView }
  | { type: "saveFailed"; code: string; detail?: SaveDetail; progress?: SaveProgress | null };

/** The catalog rows the editor draws with: palette rows, then layout rows win per key (as for the specs). */
export function editorItems(
  layoutItems: readonly LayoutItem[],
  palette: readonly MapItemDto[],
): LayoutItem[] {
  return [...new Map([...palette, ...layoutItems].map((i) => [i.builtinKey, i])).values()];
}

/** Layout rows are listed last so they win over the palette rows for the same key. */
export function editorSpecs(
  layoutItems: readonly LayoutItem[],
  palette: readonly MapItemDto[],
): ItemSpecLookup {
  return catalogSpecs([...palette, ...layoutItems], registrySpecs);
}

export function initEditor(
  view: MapView,
  palette: MapItemDto[] = [],
  seatSets: SeatSetDto[] = [],
): EditorState {
  const specs = editorSpecs(view.items, palette);
  const loaded = draftFromLayout(view.layout, view.unplaced, view.seatShapes ?? {});
  // Older layouts may hold a fixture on a desk: drop it from the draft (a read-only view keeps what is stored).
  const { draft, dropped } = view.truncated
    ? { draft: loaded, dropped: 0 }
    : withoutDeskFixtures(loaded, specs);
  return {
    history: startHistory(draft),
    baseline: loaded,
    baseVersion: view.version,
    readOnly: view.truncated,
    seatDevices: view.seatDevices,
    layoutItems: view.items,
    palette,
    seatSets,
    specs,
    selection: [],
    nudge: null,
    tool: null,
    notice: dropped > 0 ? { kind: "cleaned", count: dropped } : null,
    save: { status: "idle" },
  };
}

export type SaveRefusal =
  | { ok: false; reason: "read_only" | "unplaced" }
  | { ok: false; reason: "invalid"; code: string };

/**
 * The pre-Save check: the PUT body built with dry-run ids for new desks, or why the draft cannot be saved.
 * The body is for validation only; the runner builds the real one after the seats are created.
 */
export function savePayload(
  state: EditorState,
): { ok: true; value: LayoutSaveValue } | SaveRefusal {
  if (state.readOnly) return { ok: false, reason: "read_only" };
  const draft = state.history.present;
  const plan = planSave(draft);
  if (!plan.ok) return { ok: false, reason: "unplaced" };
  if (hiddenNewSeatSets(draft, state.baseline, state.seatSets).length > 0) {
    return { ok: false, reason: "invalid", code: "layout_item_hidden" };
  }
  const withIds = withPlaceholderSeatIds(draft);
  const built = buildSavePayload(withIds, state.baseVersion, state.baseline);
  if (!built.ok) return { ok: false, reason: "invalid", code: built.reason };
  const checked = validateLayoutSaveSpec(built.value, state.specs, draftShapes(withIds));
  if (!checked.ok) return { ok: false, reason: "invalid", code: checked.code };
  return { ok: true, value: built.value };
}

export type SaveBlock = "read_only" | "unplaced" | "invalid" | null;

export function editorFlags(state: EditorState): {
  dirty: boolean;
  canUndo: boolean;
  canSave: boolean;
  saveBlock: SaveBlock;
} {
  const dirty = isDirty(state.baseline, state.history.present);
  const payload = savePayload(state);
  let saveBlock: SaveBlock = null;
  if (!payload.ok) saveBlock = payload.reason;
  const conflict = state.save.status === "error" && saveErrorKind(state.save.code) === "conflict";
  return {
    dirty,
    canUndo: canUndo(state.history),
    canSave: dirty && payload.ok && state.save.status !== "saving" && !conflict,
    saveBlock,
  };
}

function applyEdit(
  state: EditorState,
  result: OpResult,
  what: "moved" | "rotated" | "deleted" | "placed" | "resized" | "floored" | "switched",
  selection: string[] = state.selection,
): EditorState {
  if (!result.ok) return { ...state, notice: { kind: "refused", code: result.code } };
  const staleError = state.save.status === "error" && saveErrorKind(state.save.code) !== "conflict";
  return {
    ...state,
    history: commit(state.history, result.draft),
    selection,
    notice: { kind: "done", what },
    save: staleError ? { status: "idle" } : state.save,
  };
}

function reduce(state: EditorState, action: EditorAction): EditorState {
  const present = state.history.present;
  const frozen = state.readOnly || state.save.status === "saving";
  switch (action.type) {
    case "select": {
      if (!present.items.some((i) => i.key === action.key)) return state;
      const has = state.selection.includes(action.key);
      const selection = action.additive
        ? has
          ? state.selection.filter((k) => k !== action.key)
          : [...state.selection, action.key]
        : [action.key];
      return { ...state, selection };
    }
    case "selectNone":
      return state.selection.length === 0 ? state : { ...state, selection: [] };
    case "selectMany": {
      const known = new Set(present.items.map((i) => i.key));
      const keys = action.keys.filter((k) => known.has(k));
      const selection = action.additive
        ? [...state.selection, ...keys.filter((k) => !state.selection.includes(k))]
        : keys;
      return { ...state, selection };
    }
    case "nudge": {
      if (frozen || state.selection.length === 0 || (action.dx === 0 && action.dy === 0)) {
        return state;
      }
      const r = moveItems(present, state.selection, action.dx, action.dy, state.specs);
      if (!r.ok) return { ...state, notice: { kind: "refused", code: r.code } };
      const sig = state.selection.join(",");
      if (state.nudge !== sig) return { ...applyEdit(state, r, "moved"), nudge: sig };
      return {
        ...state,
        history: replacePresent(state.history, r.draft),
        notice: { kind: "done", what: "moved" },
      };
    }
    case "move":
      if (frozen || state.selection.length === 0 || (action.dx === 0 && action.dy === 0)) {
        return state;
      }
      return applyEdit(
        state,
        moveItems(present, state.selection, action.dx, action.dy, state.specs),
        "moved",
      );
    case "rotate":
      if (frozen || state.selection.length === 0) return state;
      return applyEdit(state, rotateItems(present, state.selection, state.specs), "rotated");
    case "switchSet": {
      if (frozen || state.selection.length !== 1) return state;
      const item = present.items.find((i) => i.key === state.selection[0]);
      if (!item || item.kind !== "seat" || seatSetOf(item).setId === action.setId) return state;
      const dto = state.seatSets.find((x) => x.id === action.setId && !x.hidden);
      const ref = dto ? toShapeRef(dto) : null;
      // A seat without a set is already in the default set.
      if (!ref || (dto?.isDefault && seatSetOf(item).setId === null)) return state;
      // The baseline's own object for the same set keeps a switch back clean (isDirty compares by value).
      const own = state.baseline.items.find((i) => i.key === item.key)?.set;
      const set = own?.setId === ref.setId ? own : ref;
      return applyEdit(state, switchSeatSet(present, item.key, set, state.specs), "switched");
    }
    case "delete": {
      if (frozen || state.selection.length === 0) return state;
      return applyEdit(state, deleteItems(present, state.selection), "deleted", []);
    }
    case "arm": {
      if (frozen) return state;
      if (sameTool(state.tool, action.tool)) return { ...state, tool: null };
      if (reconcileTool(action.tool, present) === null) return state;
      return { ...state, tool: action.tool, selection: [] };
    }
    case "disarm":
      return state.tool === null ? state : { ...state, tool: null };
    case "place": {
      if (frozen || !state.tool) return state;
      const r = tryPlace(present, state.tool, action.x, action.y, state.specs);
      if (!r.ok) return { ...state, notice: { kind: "refused", code: r.code } };
      const next = applyEdit(state, { ok: true, draft: r.draft }, "placed", [r.key]);
      return { ...next, tool: nextTool(state.tool, r.draft) };
    }
    case "resize": {
      if (frozen || (action.w === present.w && action.h === present.h)) return state;
      const r = resizeRoom(present, action.w, action.h, state.specs);
      if (r.ok) return applyEdit(state, r, "resized");
      const max = LAYOUT_LIMITS.grid;
      const inRange = [action.w, action.h].every((n) => Number.isInteger(n) && n >= 1 && n <= max);
      return { ...state, notice: { kind: "refused", code: inRange ? "resize_cut" : r.code } };
    }
    case "floor": {
      const now = currentFloor(present);
      if (frozen || (now.kind === "single" && now.sprite === action.sprite)) return state;
      return applyEdit(state, setFloor(present, action.sprite, state.specs), "floored");
    }
    case "catalog":
      return {
        ...state,
        palette: action.items,
        specs: editorSpecs(state.layoutItems, action.items),
      };
    case "seatSets": {
      const visible = new Set(action.sets.filter((x) => !x.hidden).map((x) => x.id));
      return {
        ...state,
        seatSets: action.sets,
        tool: reconcileTool(state.tool, present, visible),
      };
    }
    case "undo": {
      if (frozen || !canUndo(state.history)) return state;
      const history = undo(state.history);
      const keys = new Set(history.present.items.map((i) => i.key));
      return {
        ...state,
        history,
        selection: state.selection.filter((k) => keys.has(k)),
        tool: reconcileTool(state.tool, history.present),
        notice: { kind: "done", what: "undone" },
      };
    }
    case "aiResized": {
      if (frozen) return state;
      const staleError =
        state.save.status === "error" && saveErrorKind(state.save.code) !== "conflict";
      return {
        ...state,
        baseline: action.draft,
        baseVersion: action.version,
        history: startHistory(action.draft),
        selection: [],
        tool: null,
        notice: { kind: "done", what: "resized" },
        save: staleError ? { status: "idle" } : state.save,
      };
    }
    case "aiDraft": {
      if (frozen) return state;
      const staleError =
        state.save.status === "error" && saveErrorKind(state.save.code) !== "conflict";
      return {
        ...state,
        history: action.replace
          ? replacePresent(state.history, action.draft)
          : commit(state.history, action.draft),
        selection: [],
        tool: null,
        notice: { kind: "done", what: "ai_draft" },
        save: staleError ? { status: "idle" } : state.save,
      };
    }
    case "saveStart":
      return state.save.status === "saving" ? state : { ...state, save: { status: "saving" } };
    case "saveDone":
      return {
        ...initEditor(action.view, state.palette, state.seatSets),
        notice: { kind: "done", what: "saved" },
      };
    case "saveFailed": {
      const save = { status: "error" as const, code: action.code, detail: action.detail };
      const p = action.progress;
      if (!p) return { ...state, save };
      // After a server change an undo would resend a DELETE or create a duplicate: start a new history.
      const keys = new Set(p.draft.items.map((i) => i.key));
      return {
        ...state,
        history: p.reset ? startHistory(p.draft) : replacePresent(state.history, p.draft),
        baseline: p.baseline,
        selection: state.selection.filter((k) => keys.has(k)),
        tool: reconcileTool(state.tool, p.draft),
        save,
      };
    }
  }
}

/** Any action other than `nudge` ends a run of arrow moves (the next nudge starts a new undo step). */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const next = reduce(state, action);
  return action.type !== "nudge" && next.nudge !== null ? { ...next, nudge: null } : next;
}
