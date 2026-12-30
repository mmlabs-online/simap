"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { composerMode } from "@/lib/chat/composer";
import { canDelete, DELETE_IDLE, deleteReducer } from "@/lib/chat/delete";
import type { MentionRange } from "@/lib/chat/mentions";
import { createPostTokenSource } from "@/lib/chat/post-token";
import { markReadWait, shouldMarkRead } from "@/lib/chat/read";
import { createSendGuard } from "@/lib/chat/sender";
import type { ChatMessageDto } from "@/lib/chat/types";
import type { Tier } from "@/lib/tier";
import { chatCopy } from "../copy/chat";
import { createChatApi, type ChatMe } from "./chat-api";
import { useChatComposer } from "./useChatComposer";
import { useChatMute } from "./useChatMute";
import { useChatImages } from "./useChatImages";
import { useChatPoll } from "./useChatPoll";
import { useChatScroll } from "./useChatScroll";
import { postToRoom } from "./quick-chat";
import { useRoomChat } from "./useRoomChat";

/**
 * The Chat tab of the side panel for one room: data, polling, identity, scroll state and throttled read marking.
 * `/read` is never called for a super-admin or while the identity is unknown (each call would be audited).
 * Also the composer (post) and the delete confirm; `tier` only decides which rows show Delete (the server decides).
 */
export function useChatPanel(
  apiFetch: ApiFetch,
  roomId: string | null,
  chatOpen: boolean,
  tier: Tier | null,
  live: boolean,
) {
  const api = useMemo(() => createChatApi(apiFetch), [apiFetch]);
  const chat = useRoomChat(api, roomId);

  const [me, setMe] = useState<ChatMe | null>(null);
  const meRef = useRef<ChatMe | null>(null);
  const meBusy = useRef(false);
  const loadMe = useCallback(async () => {
    if (meRef.current || meBusy.current) return;
    meBusy.current = true;
    const r = await api.me();
    meBusy.current = false;
    if (r.ok) {
      meRef.current = r.value;
      setMe(r.value);
    }
  }, [api]);
  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // The poll also retries an identity that is still unknown.
  const refresher = useMemo(
    () => ({
      refresh: () => {
        void loadMe();
        return chat.refresh();
      },
    }),
    [loadMe, chat.refresh],
  );
  const poll = useChatPoll(roomId, refresher, chatOpen, live);

  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === "visible");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  const scroll = useChatScroll({
    roomId,
    messages: chat.messages,
    active: chatOpen,
    hasMore: chat.hasMore,
    onNearTop: () => void chat.loadOlder(),
    layoutKey: chat.mute
      ? `${chat.mute.votes.length}:${chat.mute.declinedVotes.length}:${chat.mute.muted.length}:${chat.mute.mine !== null}`
      : "",
  });

  const access = me?.access ?? null;
  const newestId = chat.messages.at(-1)?.id ?? null;
  const want = shouldMarkRead({
    chatOpen,
    visible,
    atBottom: scroll.atBottom,
    access,
    newestId,
    lastReadId: chat.lastReadId,
    unread: chat.unread,
  });
  const lastSent = useRef<number | null>(null);
  const { markRead } = chat;
  useEffect(() => {
    if (!want || newestId === null) return;
    const send = () => {
      lastSent.current = Date.now();
      void markRead(newestId);
    };
    const wait = markReadWait(lastSent.current, Date.now());
    if (wait === 0) {
      send();
      return;
    }
    const t = window.setTimeout(send, wait);
    return () => window.clearTimeout(t);
  }, [want, newestId, markRead]);

  // "N new messages" for others' messages that arrived by a poll while the Chat tab is shown.
  const ownId = access === "member" ? (me?.memberId ?? null) : null;
  const [announce, setAnnounce] = useState<string | null>(null);
  const seen = useRef(0);
  useEffect(() => {
    if (chat.arrival.seq === seen.current) return;
    seen.current = chat.arrival.seq;
    if (!chatOpen) return;
    const n = chat.arrival.messages.filter((m) => m.author.memberId !== ownId).length;
    setAnnounce(n > 0 ? chatCopy.announceNew(n) : null);
  }, [chat.arrival, chatOpen, ownId]);
  useEffect(() => setAnnounce(null), [roomId]);

  // Post: show the own message at once (scrolled to it), then let the poll catch up.
  const { applyMessage, refresh: refreshChat } = chat;
  const { refreshNow } = poll;
  // The own message skips `arrival` (it is already in the list), so it gets its own map bubble feed (D101).
  const [ownArrival, setOwnArrival] = useState<{ seq: number; messages: ChatMessageDto[] }>({
    seq: 0,
    messages: [],
  });
  // A quick line of a round goes to the round's room, which may not be the shown one.
  const shownRoom = useRef(roomId);
  shownRoom.current = roomId;
  const post = useCallback(
    (id: string, body: string, mentions: readonly MentionRange[], token: string | null) =>
      postToRoom(
        id,
        () => api.post(id, body, mentions, token),
        () => shownRoom.current,
        (r) => {
          scroll.pinNext();
          applyMessage(r.value.message);
          setOwnArrival((cur) => ({ seq: cur.seq + 1, messages: [r.value.message] }));
          void refreshNow();
        },
        () => void refreshNow(),
      ),
    [api, scroll, applyMessage, refreshNow],
  );
  const postImage = useCallback(
    async (
      id: string,
      bytes: Uint8Array,
      mime: string,
      requestId: string,
      token: string | null,
    ) => {
      const r = await api.postImage(id, bytes, mime, requestId, token);
      if (r.ok) {
        scroll.pinNext();
        applyMessage(r.value.message);
        setOwnArrival((cur) => ({ seq: cur.seq + 1, messages: [r.value.message] }));
        void refreshNow();
      }
      return r;
    },
    [api, scroll, applyMessage, refreshNow],
  );
  const images = useChatImages(api, roomId, chat.messages);
  const onNotCheckedIn = useCallback(() => void refreshChat(), [refreshChat]);
  // The security check of a post (D272): the composer's slot attaches its widget to this source.
  const [challengeOpen, setChallengeOpen] = useState(false);
  const tokens = useMemo(() => createPostTokenSource({ onChallenge: setChallengeOpen }), []);
  const mine = chat.mute?.mine ?? null;
  const muted = mine !== null;
  const composer = {
    mode: composerMode({ status: chat.status, canPost: chat.canPost, access, muted }),
    ...useChatComposer({ roomId, post, postImage, onNotCheckedIn, tokens, muted }),
    mutedUntil: mine,
    check: { siteKey: chat.postCheckSiteKey, source: tokens, open: challengeOpen },
    searchMentions: api.mentionable,
  };

  const mute = useChatMute({
    api,
    roomId,
    view: chat.mute,
    applyMuteVote: chat.applyMuteVote,
    dropMuteVote: chat.dropMuteVote,
    dropMuted: chat.dropMuted,
    expireMute: chat.expireMute,
    refreshNow,
    reload: chat.refresh,
    ownId,
    chatOpen,
    canEnd: tier === "admin",
  });

  // Delete: confirm inline, one request at a time.
  const [del, dispatch] = useReducer(deleteReducer, DELETE_IDLE);
  const delGuard = useMemo(() => createSendGuard(), []);
  const scrollEl = scroll.ref;
  const onConfirm = useCallback(
    async (id: string) => {
      if (roomId === null) return;
      await delGuard.run(async () => {
        dispatch({ type: "start", id });
        const r = await api.remove(roomId, id);
        if (r.ok) {
          applyMessage(r.value.message);
          dispatch({ type: "done" });
          setAnnounce(chatCopy.deleted);
          scrollEl.current?.focus();
        } else if (r.code === "not_found") {
          dispatch({ type: "cancel" });
          void refreshChat();
        } else {
          dispatch({ type: "fail", code: r.code });
        }
      });
    },
    [roomId, api, delGuard, applyMessage, refreshChat, scrollEl],
  );
  useEffect(() => dispatch({ type: "reset" }), [roomId]);
  useEffect(() => {
    if (chat.status === "ready") dispatch({ type: "gone", messages: chat.messages });
  }, [chat.status, chat.messages]);

  return {
    /** The Chat tab count; undefined = none (zero, super-admin or still loading). */
    unread: access === "super_admin" || chat.unread <= 0 ? undefined : chat.unread,
    refreshNow: poll.refreshNow,
    /** Messages that arrived by a poll (newest batch), for the map's speech bubbles. */
    arrival: chat.arrival,
    /** The caller's own posts, one per send, for their own map bubble (D101). */
    ownArrival,
    /** A text post to any room (the quick lines of GAM-16). */
    post,
    /** Props of `ChatComposer`, minus `checkIn`. */
    composer,
    view: {
      status: chat.status,
      messages: chat.messages,
      hasMore: chat.hasMore,
      loadingOlder: chat.loadingOlder,
      olderError: chat.olderError,
      stale: poll.stale,
      ownMemberId: ownId,
      images,
      scroll,
      announce,
      mute,
      actions: {
        canDelete: (m: ChatMessageDto) => canDelete({ message: m, ownMemberId: ownId, tier }),
        state: del,
        onAsk: (id: string) => dispatch({ type: "ask", id }),
        onCancel: () => dispatch({ type: "cancel" }),
        onConfirm: (id: string) => void onConfirm(id),
      },
      onRetry: () => void chat.refresh(),
      onLoadOlder: () => void chat.loadOlder(),
    },
  };
}
