"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { PICKER_IDLE, pickerReducer, pickerView } from "@/lib/chat/mention-picker";
import type { MentionableMember } from "@/lib/chat/types";
import type { ChatResult } from "./chat-api";

export type SearchMentions = (
  q: string,
  signal?: AbortSignal,
) => Promise<ChatResult<MentionableMember[]>>;

const DEBOUNCE_MS = 150;

/**
 * Suggestion state for the @ list: debounced search with abort and a sequence guard, the empty-query answer cached
 * for the life of the mount. A failure closes the list silently. `update(null)` closes it.
 */
export function useMentionSuggest(search: SearchMentions | undefined) {
  const [state, dispatch] = useReducer(pickerReducer, PICKER_IDLE);
  const seq = useRef(0);
  const timer = useRef<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const last = useRef<string | null>(null);
  const cache = useRef<MentionableMember[] | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    abort.current?.abort();
    abort.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const update = useCallback(
    (query: string | null) => {
      if (query !== null && query === last.current) return;
      last.current = query;
      cancel();
      const n = ++seq.current;
      if (query === null || !search) {
        dispatch({ type: "query", query: null, seq: n });
        return;
      }
      if (query === "" && cache.current) {
        dispatch({ type: "query", query, seq: n, cached: cache.current });
        return;
      }
      dispatch({ type: "query", query, seq: n });
      timer.current = window.setTimeout(async () => {
        timer.current = null;
        const ctl = new AbortController();
        abort.current = ctl;
        const r = await search(query, ctl.signal);
        if (n !== seq.current) return;
        if (r.ok) {
          if (query === "") cache.current = r.value;
          dispatch({ type: "result", seq: n, options: r.value });
        } else {
          dispatch({ type: "fail", seq: n });
        }
      }, DEBOUNCE_MS);
    },
    [search, cancel],
  );

  const close = useCallback(() => {
    cancel();
    last.current = null;
    seq.current++;
    dispatch({ type: "close" });
  }, [cancel]);

  return { state, view: pickerView(state), dispatch, update, close };
}
