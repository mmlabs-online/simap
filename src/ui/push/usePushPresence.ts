"use client";

import { useEffect, useRef } from "react";
import { presenceReply } from "@/lib/push/presence";

/** Answers the worker's presence request (D106): which room is shown, whether its chat is open, and whether this tab is visible. */
export function usePushPresence(roomId: string | null, chatOpen: boolean) {
  const latest = useRef({ roomId, chatOpen });
  latest.current = { roomId, chatOpen };
  useEffect(() => {
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMessage = (event: MessageEvent) => {
      const reply = presenceReply(event.data, {
        ...latest.current,
        visible: document.visibilityState === "visible",
      });
      if (reply !== null) event.ports[0]?.postMessage(reply);
    };
    sw.addEventListener("message", onMessage);
    sw.startMessages();
    return () => sw.removeEventListener("message", onMessage);
  }, []);
}
