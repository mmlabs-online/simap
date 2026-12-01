import { useEffect, useRef, useState } from "react";
import { applyArrival, liveBubbles, nextExpiry, type Bubbles } from "@/lib/chat/bubbles";
import type { ChatMessageDto } from "@/lib/chat/types";

const NONE: Bubbles = {};

/**
 * Speech bubbles (PRE-08) from messages that arrived by a poll: each new `arrival.seq` is applied once.
 * The initial load and older history never reach `arrival`. Cleared when the room changes.
 */
export function useChatBubbles(
  arrival: { seq: number; messages: readonly ChatMessageDto[] },
  roomId: string | null,
): Bubbles {
  const [bubbles, setBubbles] = useState<Bubbles>(NONE);
  const last = useRef(arrival.seq);
  const arrivalRef = useRef(arrival);
  arrivalRef.current = arrival;

  useEffect(() => {
    last.current = arrivalRef.current.seq;
    setBubbles(NONE);
  }, [roomId]);

  useEffect(() => {
    if (arrival.seq === last.current) return;
    last.current = arrival.seq;
    if (arrival.seq === 0 || arrival.messages.length === 0) return;
    setBubbles((cur) => applyArrival(liveBubbles(cur, Date.now()), arrival.messages, Date.now()));
  }, [arrival]);

  useEffect(() => {
    const at = nextExpiry(bubbles);
    if (at === null) return;
    const t = window.setTimeout(
      () => setBubbles((cur) => liveBubbles(cur, Date.now())),
      Math.max(0, at - Date.now()),
    );
    return () => window.clearTimeout(t);
  }, [bubbles]);

  return bubbles;
}
