"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { openRoomRequest, PUSH_ROOM_PARAM } from "@/lib/push/open-room";

/** Answers the worker's "open this room" message from a notification click: ack, then go to the room's check-in view. */
export function usePushOpenRoom() {
  const router = useRouter();
  useEffect(() => {
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMessage = (event: MessageEvent) => {
      const roomId = openRoomRequest(event.data);
      if (roomId === null) return;
      event.ports[0]?.postMessage("ok");
      router.push(`/checkin?${PUSH_ROOM_PARAM}=${roomId}`);
    };
    sw.addEventListener("message", onMessage);
    sw.startMessages();
    return () => sw.removeEventListener("message", onMessage);
  }, [router]);
}
