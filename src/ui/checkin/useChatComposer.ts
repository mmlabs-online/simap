"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { composerCheck, composerSendable } from "@/lib/chat/composer";
import { sendComposed } from "@/lib/chat/image-send";
import {
  buildMentionPost,
  picksAfterSend,
  type MentionPick,
  type MentionRange,
} from "@/lib/chat/mentions";
import { createSendGuard, draftAfterSend } from "@/lib/chat/sender";
import type { ChatResult } from "./chat-api";
import { useChatImage } from "./useChatImage";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * The composer state of one room: draft, in-flight flag, last error and the 429 lock. All of it resets when the
 * shown room changes. A result that arrives after a room switch is dropped. Never retries a post, except the one
 * bounded retry of the text after an image (`sendComposed`).
 */
export function useChatComposer({
  roomId,
  post,
  postImage,
  onNotCheckedIn,
}: {
  roomId: string | null;
  post: (roomId: string, body: string, mentions: MentionRange[]) => Promise<ChatResult<unknown>>;
  postImage: (
    roomId: string,
    bytes: Uint8Array,
    mime: string,
    requestId: string,
  ) => Promise<ChatResult<unknown>>;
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
  const picksRef = useRef<MentionPick[]>([]);
  const [picks, setPicks] = useState<MentionPick[]>([]);
  const image = useChatImage(roomId);
  const { attachmentRef, preparingRef, clearIf, clearError } = image;

  const setDraft = useCallback((v: string) => {
    draftRef.current = v;
    setDraftState(v);
  }, []);

  /** Remember a picked member; picks whose text was edited away are dropped. `draft` is the text after the pick. */
  const addPick = useCallback((p: MentionPick, draft: string) => {
    const next = buildMentionPost(draft, [...picksRef.current, p]).kept;
    picksRef.current = next;
    setPicks(next);
  }, []);

  useEffect(() => {
    roomRef.current = roomId;
    draftRef.current = "";
    picksRef.current = [];
    setPicks([]);
    lockRef.current = null;
    setDraftState("");
    setErrorCode(null);
    setLockedUntil(null);
    setSending(false);
  }, [roomId]);

  const send = useCallback(async (): Promise<void> => {
    const id = roomId;
    const sent = draftRef.current;
    const att = attachmentRef.current;
    if (id === null || preparingRef.current) return;
    const check = composerCheck(sent);
    if (!composerSendable(check, att ? "ready" : "none")) return;
    if (lockRef.current !== null && Date.now() < lockRef.current) return;
    await guard.run(async () => {
      setErrorCode(null);
      clearError();
      setSending(true);
      const o = await sendComposed({
        hasImage: att !== null,
        hasText: check.canSend,
        postImage: () => postImage(id, att!.bytes, att!.mime, att!.requestId),
        postText: () => post(id, sent, buildMentionPost(sent, picksRef.current).mentions),
        sleep,
        cancelled: () => roomRef.current !== id,
        onImagePosted: () => {
          if (roomRef.current === id) clearIf(att!.requestId);
        },
      });
      if (roomRef.current !== id) return;
      setSending(false);
      const ok = o.error === null;
      const draftNow = draftAfterSend({ current: draftRef.current, sent, ok });
      const nextPicks = picksAfterSend({
        ok,
        draftCleared: draftNow === "",
        picks: picksRef.current,
      });
      picksRef.current = nextPicks;
      setPicks(nextPicks);
      if (!o.error) {
        setDraft(draftNow);
        return;
      }
      setErrorCode(o.error.code);
      if (o.error.code === "too_many_messages" || o.error.code === "too_many_images") {
        const until = Date.now() + (o.error.retryAfterS ?? 5) * 1000;
        lockRef.current = until;
        setLockedUntil(until);
      }
      if (o.error.code === "not_checked_in_here") onNotCheckedIn();
    });
  }, [
    roomId,
    guard,
    post,
    postImage,
    onNotCheckedIn,
    setDraft,
    attachmentRef,
    preparingRef,
    clearIf,
    clearError,
  ]);

  return {
    draft,
    setDraft,
    sending,
    errorCode,
    lockedUntil,
    send,
    picks,
    addPick,
    image,
  };
}
