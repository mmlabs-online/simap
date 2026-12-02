"use client";

import { useEffect, useMemo, useState } from "react";
import { isLiveCount, stripUnreadPrefix, withUnreadPrefix } from "@/lib/tab-title";
import { useApiFetch } from "../auth/api-fetch-context";
import { createChatApi } from "../checkin/chat-api";
import { useShownRoom } from "./ShownRoomProvider";

const POLL_MS = 60_000;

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
  const [polled, setPolled] = useState(0);

  useEffect(() => {
    const onChange = () => setHidden(document.visibilityState === "hidden");
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const live = isLiveCount({ checkinMounted, hidden, published: unread });

  useEffect(() => {
    if (roomId === null || live) return;
    let stop = false;
    const fetchCount = async () => {
      const r = await chatApi.list(roomId, { limit: 1 });
      if (stop) return;
      if (r.ok) setPolled(r.value.unread);
      else if (r.code === "not_found") setRoom(null);
    };
    void fetchCount();
    const timer = setInterval(() => void fetchCount(), POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [chatApi, roomId, live, setRoom]);

  const count = roomId === null ? 0 : live ? (unread ?? 0) : polled;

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
