"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatImageMime } from "@/lib/validate/chat-image";
import { prepareChatImage } from "./chat-image";

export type ChatAttachment = {
  bytes: Uint8Array;
  mime: ChatImageMime;
  width: number;
  height: number;
  previewUrl: string;
  /** One per prepared attachment: every Send of the same attachment replays instead of posting twice (A2). */
  requestId: string;
};

/**
 * The image attached to the composer of one room. A new file is prepared while the old attachment stays; a stale
 * result is dropped. Owns the preview URL and revokes it on replace, remove, clear, room change and unmount.
 */
export function useChatImage(roomId: string | null) {
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const token = useRef(0);
  const current = useRef<ChatAttachment | null>(null);
  const preparingRef = useRef(false);
  const setBusy = useCallback((v: boolean) => {
    preparingRef.current = v;
    setPreparing(v);
  }, []);

  const set = useCallback((next: ChatAttachment | null) => {
    if (current.current) URL.revokeObjectURL(current.current.previewUrl);
    current.current = next;
    setAttachment(next);
  }, []);

  const attach = useCallback(
    async (file: Blob, nextNotice: string | null = null) => {
      const mine = ++token.current;
      setBusy(true);
      setError(null);
      setNotice(nextNotice);
      const r = await prepareChatImage(file);
      if (mine !== token.current) return;
      setBusy(false);
      if (!r.ok) {
        setError(r.code);
        return;
      }
      const previewUrl = URL.createObjectURL(
        new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: r.mime }),
      );
      set({
        bytes: r.bytes,
        mime: r.mime,
        width: r.width,
        height: r.height,
        previewUrl,
        requestId: crypto.randomUUID(),
      });
    },
    [set, setBusy],
  );

  const reset = useCallback(() => {
    token.current++;
    set(null);
    setBusy(false);
    setError(null);
    setNotice(null);
  }, [set, setBusy]);

  /** A refused drop: shows the notice and leaves the attachment alone. */
  const refuse = useCallback((n: string) => setNotice(n), []);
  const clearIf = useCallback(
    (requestId: string) => {
      if (current.current?.requestId === requestId) reset();
    },
    [reset],
  );
  const clearError = useCallback(() => setError(null), []);

  useEffect(() => reset, [roomId, reset]);

  return {
    attachment,
    attachmentRef: current,
    preparing,
    preparingRef,
    error,
    notice,
    attach,
    refuse,
    remove: reset,
    clearIf,
    clearError,
  };
}
