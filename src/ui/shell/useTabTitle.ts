"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createUnreadTitlePoll } from "@/lib/chat/unread-title-poll";
import { createUnreadSummaryPoll, type UnreadSummary } from "@/lib/chat/unread-summary-poll";
import {
  bellForTab,
  faviconBadgeOn,
  isLiveCount,
  stripUnreadPrefix,
  tabUnreadTotal,
  withUnreadPrefix,
} from "@/lib/tab-title";
import { useApiFetch } from "../auth/api-fetch-context";
import { createChatApi } from "../checkin/chat-api";
import { useNotifications } from "../notifications/NotificationsProvider";
import { createNotificationsApi } from "../notifications/notifications-api";
import { useShownRoom } from "./ShownRoomProvider";
import { useFaviconBadge } from "./useFaviconBadge";

/**
 * Prefixes `document.title` and puts a red dot on the favicon while the total is above 0 (PRE-08, D104, D131).
 * Total = the shown room's unread chat (the visible check-in view publishes the live count; elsewhere and while the tab
 * is hidden it is fetched every 60 s) + unread mentions in other rooms and, while hidden, unread bell notifications
 * (both from the summary, every 60 s) + the bell's own count while visible; chat-mention bell rows are left out of both (D132). A failed fetch keeps the last count.
 */
export function useTabTitle(): void {
  const apiFetch = useApiFetch();
  const chatApi = useMemo(() => createChatApi(apiFetch), [apiFetch]);
  const { roomId, unread, checkinMounted, setRoom } = useShownRoom();
  const [hidden, setHidden] = useState(false);
  const [count, setCount] = useState(0);
  const notifications = useNotifications();
  const bell = notifications?.unread ?? 0;
  const bellChatMention = notifications?.unreadChatMention ?? 0;
  const notificationsApi = useMemo(() => createNotificationsApi(apiFetch), [apiFetch]);
  const [summary, setSummary] = useState<UnreadSummary>({ mentions: 0, notifications: null });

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

  const summaryRef = useRef<ReturnType<typeof createUnreadSummaryPoll> | null>(null);

  useEffect(() => {
    const poll = createUnreadSummaryPoll({
      load: async (excludeRoom) => {
        const r = await notificationsApi.unreadSummary(excludeRoom);
        return r.ok ? { ok: true, ...r.value } : { ok: false, code: r.code };
      },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      onSummary: setSummary,
    });
    summaryRef.current = poll;
    return () => {
      summaryRef.current = null;
      poll.dispose();
    };
  }, [notificationsApi]);

  useEffect(() => {
    summaryRef.current?.update({ roomId, hidden });
  }, [notificationsApi, roomId, hidden]);

  const total = tabUnreadTotal({
    room: count,
    mentions: summary.mentions,
    bell: bellForTab({
      hidden,
      provider: bell,
      providerChatMention: bellChatMention,
      polled: summary.notifications,
    }),
  });
  useFaviconBadge(faviconBadgeOn(total));

  useEffect(() => {
    const apply = () => {
      const next = withUnreadPrefix(stripUnreadPrefix(document.title), total);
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
  }, [total]);
}
