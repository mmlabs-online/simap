"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { composerCheck } from "@/lib/chat/composer";
import { createSendGuard, draftAfterSend } from "@/lib/chat/sender";
import type { ChatResult } from "./chat-api";

/**
 * The composer state of one room: draft, in-flight flag, last error and the 429 lock. All of it resets when the
 * shown room changes. A result that arrives after a room switch is dropped. Never retries.
 */
export function useChatComposer({
  roomId,
  post,
  onNotCheckedIn,
}: {
  roomId: string | null;
  post: (roomId: string, body: string) => Promise<ChatResult<unknown>>;
  onNotCheckedIn: () => void;
}) {
  const [draft, setDraftState] = useState("");
  const [sending, setSending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const guard = useMemo(() => createSendGuard(), []);
  const draftRef = useRef("");
  const roomRef = useRef(roomId);
  const lockRef = useRef<number | null>(null);

  const setDraft = useCallback((v: string) => {
    draftRef.current = v;
    setDraftState(v);
  }, []);

  useEffect(() => {
    roomRef.current = roomId;
    draftRef.current = "";
    lockRef.current = null;
    setDraftState("");
    setErrorCode(null);
    setLockedUntil(null);
    setSending(false);
  }, [roomId]);

  const send = useCallback(async (): Promise<void> => {
    const id = roomId;
    const sent = draftRef.current;
    if (id === null || !composerCheck(sent).canSend) return;
    if (lockRef.current !== null && Date.now() < lockRef.current) return;
    await guard.run(async () => {
      setErrorCode(null);
      setSending(true);
      const r = await post(id, sent);
      if (roomRef.current !== id) return;
      setSending(false);
      if (r.ok) {
        setDraft(draftAfterSend({ current: draftRef.current, sent, ok: true }));
        return;
      }
      setErrorCode(r.code);
      if (r.code === "too_many_messages") {
        const until = Date.now() + (r.retryAfterS ?? 5) * 1000;
        lockRef.current = until;
        setLockedUntil(until);
      }
      if (r.code === "not_checked_in_here") onNotCheckedIn();
    });
  }, [roomId, guard, post, onNotCheckedIn, setDraft]);

  return { draft, setDraft, sending, errorCode, lockedUntil, send };
}
