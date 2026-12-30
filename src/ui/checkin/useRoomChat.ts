"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { maxId } from "@/lib/chat/ids";
import { mergeMessages } from "@/lib/chat/merge";
import type { ChatMuteState } from "@/lib/chat/mute";
import { createMuteStore, type MuteView } from "@/lib/chat/mute-view";
import { rollbackLastRead } from "@/lib/chat/read";
import type { ChatListResponse, ChatMessageDto } from "@/lib/chat/types";
import type { ChatApi } from "./chat-api";

/** Extra `after` pages fetched in one poll before falling back to a full reload; also caps the deletion catch-up. */
const MAX_CATCH_UP = 4;
const DELETED_PAGE = 200;

export type RoomChatState = {
  roomId: string | null;
  status: "loading" | "ready" | "error";
  errorCode: string | null;
  messages: ChatMessageDto[];
  /** Older messages exist (taken only from the first load and `before` pages). */
  hasMore: boolean;
  unread: number;
  lastReadId: string | null;
  canPost: boolean;
  /** Site key of the post check (D272), from the latest list answer; null = none. */
  postCheckSiteKey: string | null;
  /** Mute votes and mutes (PRE-08); null = the list answer had none. */
  mute: MuteView | null;
  deletedCursor: string | null;
  loadingOlder: boolean;
  olderError: string | null;
  /** Messages that came in by a poll, newest batch; `seq` changes with every batch. */
  arrival: { seq: number; messages: ChatMessageDto[] };
};

const INITIAL: RoomChatState = {
  roomId: null,
  status: "loading",
  errorCode: null,
  messages: [],
  hasMore: false,
  unread: 0,
  lastReadId: null,
  canPost: false,
  postCheckSiteKey: null,
  mute: null,
  deletedCursor: null,
  loadingOlder: false,
  olderError: null,
  arrival: { seq: 0, messages: [] },
};

/**
 * One room's chat: the latest 50 on open, `after` + `deletedAfter` on `refresh` (polling), `before` on `loadOlder`.
 * Answers for another room or an older room epoch are dropped. `refresh` keeps the data on failure and resolves to
 * true when the reads worked.
 */
export function useRoomChat(api: ChatApi, roomId: string | null) {
  const [state, setState] = useState<RoomChatState>(INITIAL);
  const ref = useRef<RoomChatState>(INITIAL);
  const epoch = useRef(0);
  const mounted = useRef(true);
  const olderBusy = useRef(false);
  const [mutes] = useState(() => createMuteStore());

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const commit = useCallback((next: RoomChatState) => {
    ref.current = next;
    setState(next);
  }, []);

  const initial = useCallback(
    async (id: string): Promise<boolean> => {
      const mine = ++epoch.current;
      olderBusy.current = false;
      mutes.reset();
      commit({ ...INITIAL, roomId: id });
      const ticket = mutes.listStarted();
      const r = await api.list(id);
      if (!mounted.current || mine !== epoch.current) return r.ok;
      if (!r.ok) {
        commit({ ...INITIAL, roomId: id, status: "error", errorCode: r.code });
        return false;
      }
      const v = r.value;
      commit({
        ...INITIAL,
        roomId: id,
        status: "ready",
        messages: mergeMessages([], v.messages),
        hasMore: v.hasMore,
        unread: v.unread,
        lastReadId: v.lastReadId,
        canPost: v.canPost,
        postCheckSiteKey: v.postCheckSiteKey ?? null,
        mute: mutes.listAnswered(ticket, v.mute),
        deletedCursor: v.deletedCursor,
      });
      return true;
    },
    [api, commit, mutes],
  );

  useEffect(() => {
    if (roomId === null) {
      epoch.current++;
      commit(INITIAL);
      return;
    }
    void initial(roomId);
  }, [roomId, initial, commit]);

  const refresh = useCallback(async (): Promise<boolean> => {
    if (roomId === null) return false;
    const start = ref.current;
    if (start.roomId !== roomId || start.status === "error") return initial(roomId);
    if (start.status === "loading") return true;
    const mine = epoch.current;
    let newest = start.messages.at(-1)?.id ?? null;
    let cursor = start.deletedCursor;
    for (let page = 0; page <= MAX_CATCH_UP; page++) {
      const ticket = mutes.listStarted();
      const r = await api.list(roomId, {
        ...(newest !== null ? { after: newest } : {}),
        ...(cursor !== null ? { deletedAfter: cursor } : {}),
      });
      if (!mounted.current || mine !== epoch.current) return r.ok;
      if (!r.ok) return false;
      const v: ChatListResponse = r.value;
      const cur = ref.current;
      const known = new Set(cur.messages.map((m) => m.id));
      const fresh = v.messages.filter((m) => !known.has(m.id) && !m.deleted);
      commit({
        ...cur,
        messages: mergeMessages(cur.messages, v.messages, v.deletedIds),
        // `hasMore` of an `after` page means "more newer", so only an empty list takes it from the page.
        hasMore: newest === null ? v.hasMore : cur.hasMore,
        unread: v.unread,
        lastReadId: maxId(cur.lastReadId, v.lastReadId),
        canPost: v.canPost,
        postCheckSiteKey: v.postCheckSiteKey ?? null,
        mute: mutes.listAnswered(ticket, v.mute),
        deletedCursor: v.deletedCursor,
        arrival: fresh.length > 0 ? { seq: cur.arrival.seq + 1, messages: fresh } : cur.arrival,
      });
      cursor = v.deletedCursor;
      const moreNewer = newest !== null && v.hasMore && v.messages.length > 0;
      if (!moreNewer && v.deletedIds.length < DELETED_PAGE) return true;
      if (v.messages.length > 0) newest = v.messages.at(-1)!.id;
    }
    return initial(roomId);
  }, [api, roomId, initial, commit, mutes]);

  const loadOlder = useCallback(async (): Promise<void> => {
    const cur = ref.current;
    if (roomId === null || cur.roomId !== roomId || olderBusy.current) return;
    const oldest = cur.messages[0]?.id;
    if (!cur.hasMore || oldest === undefined) return;
    const mine = epoch.current;
    olderBusy.current = true;
    commit({ ...cur, loadingOlder: true, olderError: null });
    const r = await api.list(roomId, { before: oldest });
    if (!mounted.current || mine !== epoch.current) return;
    olderBusy.current = false;
    const now = ref.current;
    if (!r.ok) {
      commit({ ...now, loadingOlder: false, olderError: r.code });
      return;
    }
    commit({
      ...now,
      messages: mergeMessages(now.messages, r.value.messages),
      hasMore: r.value.hasMore,
      loadingOlder: false,
    });
  }, [api, roomId, commit]);

  const markRead = useCallback(
    async (upTo: string): Promise<boolean> => {
      if (roomId === null) return false;
      const mine = epoch.current;
      const before = ref.current;
      if (before.roomId !== roomId) return false;
      const optimistic = maxId(before.lastReadId, upTo);
      commit({ ...before, unread: 0, lastReadId: optimistic });
      const r = await api.markRead(roomId, upTo);
      if (!mounted.current || mine !== epoch.current) return r.ok;
      const cur = ref.current;
      if (!r.ok) {
        const back = rollbackLastRead(cur.lastReadId, optimistic, before.lastReadId);
        if (back.rolledBack) {
          commit({ ...cur, lastReadId: back.lastReadId, unread: before.unread });
        }
        return false;
      }
      commit({
        ...cur,
        unread: r.value.unread,
        lastReadId: maxId(cur.lastReadId, r.value.lastReadId),
      });
      return true;
    },
    [api, roomId, commit],
  );

  /** Puts one message (own post, own delete answer) into the list without touching `arrival`, cursor or unread. */
  const applyMessage = useCallback(
    (m: ChatMessageDto) => {
      const cur = ref.current;
      if (roomId === null || cur.roomId !== roomId) return;
      commit({ ...cur, messages: mergeMessages(cur.messages, [m]) });
    },
    [roomId, commit],
  );

  /** The answer of a vote call: newer than any list request under way. */
  const applyMuteVote = useCallback(
    (s: ChatMuteState) => commit({ ...ref.current, mute: mutes.voteAnswered(s) }),
    [commit, mutes],
  );
  const dropMuteVote = useCallback(
    (id: string) => commit({ ...ref.current, mute: mutes.dropVote(id) }),
    [commit, mutes],
  );
  const dropMuted = useCallback(
    (memberId: string, own: boolean) =>
      commit({ ...ref.current, mute: mutes.dropMuted(memberId, own) }),
    [commit, mutes],
  );
  const expireMute = useCallback(() => {
    const mute = mutes.expire();
    if (mute !== ref.current.mute) commit({ ...ref.current, mute });
    return mute;
  }, [commit, mutes]);

  const shown = state.roomId === roomId && roomId !== null ? state : INITIAL;
  return {
    ...shown,
    refresh,
    loadOlder,
    markRead,
    applyMessage,
    applyMuteVote,
    dropMuteVote,
    dropMuted,
    expireMute,
  };
}
