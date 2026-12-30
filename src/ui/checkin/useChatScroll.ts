"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessageDto } from "@/lib/chat/types";

const NEAR_BOTTOM_PX = 64;
const NEAR_TOP_PX = 48;

export type ChatScroll = {
  ref: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  /** True while the list is within 64 px of the bottom (or not scrollable). */
  atBottom: boolean;
  /** Newer messages arrived while the reader is scrolled up. */
  newBelow: boolean;
  jumpToNew: () => void;
  /** The next change of the newest message scrolls to the bottom and pins (an own post), even when scrolled up. */
  pinNext: () => void;
};

/**
 * Scroll behaviour of the message list: opens at the bottom, stays pinned to the bottom for new messages, keeps the
 * reading position when an older page is added, and loads older messages once per page when scrolled near the top.
 */
export function useChatScroll({
  roomId,
  messages,
  active,
  hasMore,
  onNearTop,
  layoutKey = "",
}: {
  roomId: string | null;
  messages: readonly ChatMessageDto[];
  active: boolean;
  hasMore: boolean;
  onNearTop: () => void;
  /** Changes when something beside the list changes its height (mute cards, the muted note). */
  layoutKey?: string;
}): ChatScroll {
  const ref = useRef<HTMLDivElement | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [newBelow, setNewBelow] = useState(false);
  const pinned = useRef(true);
  const prev = useRef({
    roomId: null as string | null,
    oldest: null as string | null,
    newest: null as string | null,
    height: 0,
  });
  const forceNext = useRef(false);
  const topFor = useRef<string | null>(null);

  const pin = useCallback((value: boolean) => {
    pinned.current = value;
    setAtBottom(value);
    if (value) setNewBelow(false);
  }, []);

  const toBottom = () => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const oldest = messages[0]?.id ?? null;
  const newest = messages.at(-1)?.id ?? null;

  useLayoutEffect(() => {
    const el = ref.current;
    const p = prev.current;
    if (roomId !== p.roomId || p.newest === null) {
      toBottom();
      pin(true);
    } else if (oldest !== p.oldest && el) {
      // An older page: keep what the reader looks at.
      el.scrollTop += el.scrollHeight - p.height;
    } else if (newest !== p.newest) {
      if (forceNext.current) {
        forceNext.current = false;
        toBottom();
        pin(true);
      } else if (pinned.current) toBottom();
      else setNewBelow(true);
    }
    prev.current = { roomId, oldest, newest, height: el?.scrollHeight ?? 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, oldest, newest]);

  // The list got shorter or taller: a reader at the bottom stays there.
  useLayoutEffect(() => {
    if (pinned.current) toBottom();
  }, [layoutKey]);

  // The hidden Chat panel has no height; pin again when it is shown.
  useEffect(() => {
    if (active && pinned.current) toBottom();
  }, [active]);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
    if (bottom !== pinned.current) pin(bottom);
    if (el.scrollTop < NEAR_TOP_PX && hasMore && topFor.current !== oldest) {
      topFor.current = oldest;
      onNearTop();
    }
  }, [pin, hasMore, oldest, onNearTop]);

  const jumpToNew = useCallback(() => {
    toBottom();
    pin(true);
  }, [pin]);

  const pinNext = useCallback(() => {
    forceNext.current = true;
  }, []);

  return { ref, onScroll, atBottom, newBelow, jumpToNew, pinNext };
}
