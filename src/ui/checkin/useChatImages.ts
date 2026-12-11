"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessageDto } from "@/lib/chat/types";
import {
  createImageUrlCache,
  type ImageEntry,
  type ImageUrlCache,
} from "../deviceTypes/image-url-cache";
import type { ChatApi } from "./chat-api";

export type ChatImages = {
  url: (messageId: string) => string | null;
  status: (messageId: string) => "none" | "loading" | "ready" | "failed";
  /** Starts loading the image of this message (called when it scrolls into view). */
  request: (messageId: string) => void;
};

const entry = (id: string, hasImage = true): ImageEntry => ({ id, hasImage, imageVersion: 1 });

/**
 * Blob URLs of the image messages the member has scrolled to, in one cache per room (freed on room change and
 * unmount). Only requested ids are loaded; an unsent or aged-out image is revoked by the next sync.
 */
export function useChatImages(
  api: Pick<ChatApi, "image">,
  roomId: string | null,
  messages: readonly ChatMessageDto[],
): ChatImages {
  const [cache, setCache] = useState<ImageUrlCache | null>(null);
  const [, bump] = useState(0);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    if (roomId === null) return;
    seen.current = new Set();
    const c = createImageUrlCache({
      load: (id) => api.image(roomId, id),
      create: (b) => URL.createObjectURL(b),
      revoke: (u) => URL.revokeObjectURL(u),
      onChange: () => bump((n) => n + 1),
    });
    setCache(c);
    return () => {
      c.dispose();
      setCache(null);
    };
  }, [api, roomId]);

  const sync = useCallback(() => {
    const live = new Set(messages.filter((m) => m.image && !m.deleted).map((m) => m.id));
    cache?.sync([...seen.current].filter((id) => live.has(id)).map((id) => entry(id)));
  }, [cache, messages]);
  useEffect(sync, [sync]);

  const request = useCallback(
    (id: string) => {
      if (seen.current.has(id)) return;
      seen.current.add(id);
      sync();
    },
    [sync],
  );
  const url = useCallback((id: string) => cache?.url(entry(id)) ?? null, [cache]);
  const status = useCallback((id: string) => cache?.status(entry(id)) ?? "none", [cache]);
  return { url, status, request };
}
