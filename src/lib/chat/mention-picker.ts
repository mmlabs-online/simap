import type { KeyInfo } from "./composer";
import type { MentionableMember } from "./types";

/**
 * State of the @ suggestion list. `query` is the token text at the caret (null = no token); `forQuery` is the query
 * `options` answer. `seq` is owned by the caller: a result or failure with another `seq` is stale and ignored.
 */
export type PickerState = {
  query: string | null;
  seq: number;
  pending: boolean;
  options: MentionableMember[];
  forQuery: string | null;
  active: number;
  /** Esc was pressed; stays until the query text changes. */
  dismissed: boolean;
  /** The 6th distinct member was refused; cleared by the next query change. */
  limit: boolean;
};

export const PICKER_IDLE: PickerState = {
  query: null,
  seq: 0,
  pending: false,
  options: [],
  forQuery: null,
  active: 0,
  dismissed: false,
  limit: false,
};

export type PickerAction =
  | { type: "query"; query: string | null; seq: number; cached?: MentionableMember[] }
  | { type: "result"; seq: number; options: MentionableMember[] }
  | { type: "fail"; seq: number }
  | { type: "move"; delta: 1 | -1 }
  | { type: "dismiss" }
  | { type: "close" }
  | { type: "limit" };

export function pickerReducer(s: PickerState, a: PickerAction): PickerState {
  switch (a.type) {
    case "query": {
      if (a.query === null) return { ...PICKER_IDLE, seq: a.seq };
      const changed = a.query !== s.query;
      const base = { ...s, query: a.query, seq: a.seq, dismissed: changed ? false : s.dismissed };
      if (changed) base.limit = false;
      if (a.cached) {
        return { ...base, pending: false, options: a.cached, forQuery: a.query, active: 0 };
      }
      return { ...base, pending: true };
    }
    case "result":
      if (a.seq !== s.seq || s.query === null) return s;
      return { ...s, pending: false, options: a.options, forQuery: s.query, active: 0 };
    case "fail":
      if (a.seq !== s.seq) return s;
      return { ...s, pending: false, options: [], forQuery: null, active: 0 };
    case "move": {
      const n = s.options.length;
      return n === 0 ? s : { ...s, active: (s.active + a.delta + n) % n };
    }
    case "dismiss":
      return { ...s, dismissed: true };
    case "close":
      return { ...PICKER_IDLE, seq: s.seq };
    case "limit":
      return { ...s, limit: true };
  }
}

export type PickerView = {
  /** The options are for the current query and can be picked. */
  fresh: boolean;
  /** Rows to show (possibly stale while a newer answer is pending). */
  rows: MentionableMember[];
  loading: boolean;
  empty: boolean;
  limit: boolean;
  /** Anything to show in the popup. */
  visible: boolean;
};

export function pickerView(s: PickerState): PickerView {
  const live = s.query !== null && !s.dismissed;
  const fresh = live && s.forQuery === s.query && s.options.length > 0;
  const rows = live ? s.options : [];
  const loading = live && s.pending && rows.length === 0;
  const empty = live && !s.pending && s.forQuery === s.query && s.options.length === 0;
  const limit = live && s.limit;
  return {
    fresh,
    rows,
    loading,
    empty,
    limit,
    visible: rows.length > 0 || loading || empty || limit,
  };
}

export type MentionKeyAction =
  | "next"
  | "prev"
  | "pick"
  | "swallow"
  | "close"
  | "closeNewline"
  | "none";

/**
 * What a keydown does while the suggestion list may be open. `hasFreshOptions` = at least one option for the
 * current query; `pending` = a request for the current query is in flight. "none" falls through to the composer.
 */
export function mentionKeyAction(
  e: KeyInfo,
  o: { hasFreshOptions: boolean; pending: boolean },
): MentionKeyAction {
  if (e.isComposing || e.keyCode === 229 || e.composing) return "none";
  if (e.altKey || e.ctrlKey || e.metaKey) return "none";
  const open = o.hasFreshOptions;
  const live = open || o.pending;
  switch (e.key) {
    case "ArrowDown":
      return open && !e.shiftKey ? "next" : "none";
    case "ArrowUp":
      return open && !e.shiftKey ? "prev" : "none";
    case "Enter":
      if (!live) return "none";
      if (e.shiftKey) return "closeNewline";
      return open ? "pick" : "swallow";
    case "Tab":
      return open && !e.shiftKey ? "pick" : "none";
    case "Escape":
      return live ? "close" : "none";
    default:
      return "none";
  }
}
