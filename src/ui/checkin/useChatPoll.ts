"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { chatPollDelay } from "@/lib/chat/poll";
import { createPoller } from "@/lib/presence/poll";

type Refresher = { refresh: () => Promise<boolean> };

/**
 * Polls the room chat every 4 s (5 s after a failure) while the Chat tab is open and the browser tab visible, else at
 * the presence cadence of 45 s (60 s); paused while hidden (PRE-08). While the room event stream is live (D93) it is
 * only a 3-min safety net. The first load comes from `useRoomChat`.
 * `stale` is true after repeated failures; `refreshNow` loads at once and restarts the wait.
 */
export function useChatPoll(
  roomId: string | null,
  chat: Refresher,
  chatOpen: boolean,
  live: boolean,
) {
  const [stale, setStale] = useState(false);
  const latest = useRef(chat);
  const open = useRef(chatOpen);
  const liveRef = useRef(live);
  const poller = useRef<ReturnType<typeof createPoller> | null>(null);
  const firstRun = useRef(true);

  useEffect(() => {
    latest.current = chat;
    open.current = chatOpen;
  });

  useEffect(() => {
    if (liveRef.current === live) return;
    liveRef.current = live;
    poller.current?.reschedule();
  }, [live]);

  useEffect(() => {
    setStale(false);
    if (roomId === null) return;
    const p = createPoller({
      load: () => latest.current.refresh(),
      isVisible: () => document.visibilityState === "visible",
      now: () => Date.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (h) => window.clearTimeout(h as number),
      onStale: setStale,
      delay: (visible, failures) =>
        chatPollDelay({ visible, chatOpen: open.current, failures, live: liveRef.current }),
    });
    poller.current = p;
    document.addEventListener("visibilitychange", p.visibilityChanged);
    p.start();
    return () => {
      document.removeEventListener("visibilitychange", p.visibilityChanged);
      p.dispose();
      if (poller.current === p) poller.current = null;
    };
  }, [roomId]);

  // Opening the Chat tab loads at once and moves to the fast cadence; closing it lets the next schedule pick 45 s.
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (chatOpen) void poller.current?.refreshNow();
  }, [chatOpen]);

  const refreshNow = useCallback(() => poller.current?.refreshNow() ?? Promise.resolve(), []);
  return { stale, refreshNow };
}
