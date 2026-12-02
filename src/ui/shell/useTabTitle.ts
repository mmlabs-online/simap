"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createUnreadTitlePoll } from "@/lib/chat/unread-title-poll";
import { isLiveCount, stripUnreadPrefix, withUnreadPrefix } from "@/lib/tab-title";
import { useApiFetch } from "../auth/api-fetch-context";
import { createChatApi } from "../checkin/chat-api";
import { useShownRoom } from "./ShownRoomProvider";

/**
 * Prefixes `document.title` with the shown room's unread chat count (PRE-08, D104). The visible check-in view
 * publishes the live count; elsewhere and while the tab is hidden the count is fetched every 60 s.
 * A failed fetch keeps the last count.
 */
export function useTabTitle(): void {
  const apiFetch = useApiFetch();
  const chatApi = useMemo(() => createChatApi(apiFetch), [apiFetch]);
  const { roomId, unread, checkinMounted, setRoom } = useShownRoom();
  const [hidden, setHidden] = useState(false);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const onChange = () => setHidden(document.visibilityState === "hidden");
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const live = isLiveCount({ checkinMounted, hidden, published: unread });

  const pollRef = useRef<ReturnType<typeof createUnreadTitlePoll> | null>(null);

  useEffect(() => {
    const poll = createUnreadTitlePoll({
      load: async (id) => {
        const r = await chatApi.list(id, { limit: 1 });
        return r.ok
          ? { ok: true, unread: r.value.unread }
          : { ok: false, gone: r.code === "not_found" };
      },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      onCount: setCount,
      onGone: () => setRoom(null),
    });
    pollRef.current = poll;
    return () => {
      pollRef.current = null;
      poll.dispose();
    };
  }, [chatApi, setRoom]);

  useEffect(() => {
    pollRef.current?.update({ roomId, live, unread });
  }, [roomId, live, unread]);

  useEffect(() => {
    const apply = () => {
      const next = withUnreadPrefix(stripUnreadPrefix(document.title), count);
      if (document.title !== next) document.title = next;
    };
    apply();
    // Next replaces the title on navigation; re-apply the prefix (no loop: a write of the same value is skipped).
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = stripUnreadPrefix(document.title);
    };
  }, [count]);
}
