import { useEffect, useRef, useState } from "react";
import { applyArrival, liveBubbles, nextExpiry, type Bubbles } from "@/lib/chat/bubbles";
import type { ChatMessageDto } from "@/lib/chat/types";

const NONE: Bubbles = {};

type Arrival = { seq: number; messages: readonly ChatMessageDto[] };
const NO_OWN: Arrival = { seq: 0, messages: [] };

/**
 * Speech bubbles (PRE-08) from messages that arrived by a poll, plus the caller's own posts (`own`, D101): each new
 * `seq` of either feed is applied once. The initial load and older history never reach them. Cleared when the room
 * changes.
 */
export function useChatBubbles(
  arrival: Arrival,
  roomId: string | null,
  own: Arrival = NO_OWN,
): Bubbles {
  const [bubbles, setBubbles] = useState<Bubbles>(NONE);
  const last = useRef(arrival.seq);
  const lastOwn = useRef(own.seq);
  const arrivalRef = useRef(arrival);
  arrivalRef.current = arrival;
  const ownRef = useRef(own);
  ownRef.current = own;

  useEffect(() => {
    last.current = arrivalRef.current.seq;
    lastOwn.current = ownRef.current.seq;
    setBubbles(NONE);
  }, [roomId]);

  useEffect(() => {
    if (own.seq === lastOwn.current) return;
    lastOwn.current = own.seq;
    if (own.messages.length === 0) return;
    setBubbles((cur) => applyArrival(liveBubbles(cur, Date.now()), own.messages, Date.now()));
  }, [own]);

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
