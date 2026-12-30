"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { retryLeftS } from "@/lib/chat/composer";
import type { ChatMuteState } from "@/lib/chat/mute";
import {
  muteNews,
  nextDeadline,
  untilTime,
  type MuteNews,
  type MuteView,
} from "@/lib/chat/mute-view";
import { createSendGuard } from "@/lib/chat/sender";
import { chatCopy } from "../copy/chat";
import { presenceCopy } from "../copy/presence";
import type { ChatApi } from "./chat-api";

/** The message a vote is started from, and its author. */
export type MuteTarget = { messageId: string; memberId: string; name: string };

export type MuteSide = "agree" | "decline";

/** What `RoomChat` needs for the mute button, the dialog and the cards. */
export type RoomChatMute = {
  view: MuteView;
  /** The viewer's member id; null for a super-admin or while unknown (no button, no Agree or Decline). */
  ownId: string | null;
  dialog: { target: MuteTarget; sending: boolean; errorCode: string | null } | null;
  onAsk: (target: MuteTarget) => void;
  onClose: () => void;
  onStart: () => void;
  /** The choice being sent. */
  voting: { id: string; side: MuteSide } | null;
  voteError: { voteId: string; code: string } | null;
  onVote: (voteId: string, side: MuteSide) => void;
  /** Text for the polite status region; null = silent. */
  announce: string | null;
  /** Ending a mute early (SIM-309.2); only for an Admin. */
  end?: {
    busyId: string | null;
    error: { memberId: string; code: string } | null;
    onEnd: (memberId: string, name: string) => void;
  };
};

/** Refusals that show this browser's list is out of date. */
const STALE_AFTER = new Set([
  "chat_muted",
  "already_muted",
  "mute_vote_closed",
  "not_found",
  "not_allowed",
  "room_disabled",
]);

const name = (displayName: string) =>
  displayName.trim() === "" ? presenceCopy.unnamed : displayName.trim();

function newsText(n: MuteNews, now: number): string {
  const copy = chatCopy.mute;
  switch (n.kind) {
    case "vote":
      return copy.newsVote(name(n.name), n.count, retryLeftS(n.until, now));
    case "voteAboutYou":
      return copy.newsAboutYou(retryLeftS(n.until, now));
    case "agreed":
      return copy.newsAgreed(n.count);
    case "declinedOwn":
      return copy.newsDeclined(n.count);
    case "declinedVote":
      return n.name === null ? copy.newsDeclinedAboutYou : copy.newsDeclinedVote(name(n.name));
    case "ended":
      return n.name === null ? copy.newsEndedAboutYou : copy.newsEnded(name(n.name));
    case "muted":
      return copy.newsMuted(name(n.name), untilTime(n.endsAt));
    case "selfMuted":
      return copy.newsSelfMuted(untilTime(n.endsAt));
    case "selfEnded":
      return copy.newsSelfEnded;
  }
}

/**
 * The mute vote of the shown room's chat (PRE-08): the confirm dialog, agreeing and declining, the end of votes and
 * mutes, and what is announced. No tick of its own: only the cards and the muted note count seconds.
 */
export function useChatMute({
  api,
  roomId,
  view,
  applyMuteVote,
  dropMuteVote,
  dropMuted,
  expireMute,
  refreshNow,
  ownId,
  chatOpen,
  canEnd,
}: {
  api: ChatApi;
  roomId: string | null;
  view: MuteView | null;
  applyMuteVote: (state: ChatMuteState) => void;
  dropMuteVote: (id: string) => void;
  dropMuted: (memberId: string, own: boolean) => void;
  expireMute: () => MuteView | null;
  refreshNow: () => unknown;
  ownId: string | null;
  chatOpen: boolean;
  /** An Admin, who may end a mute. The server decides. */
  canEnd: boolean;
}): RoomChatMute | undefined {
  const [target, setTarget] = useState<MuteTarget | null>(null);
  const [sending, setSending] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [voting, setVoting] = useState<{ id: string; side: MuteSide } | null>(null);
  const [voteError, setVoteError] = useState<{ voteId: string; code: string } | null>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const [endingId, setEndingId] = useState<string | null>(null);
  const [endError, setEndError] = useState<{ memberId: string; code: string } | null>(null);
  const open = useRef(chatOpen);
  open.current = chatOpen;
  const guard = useMemo(() => createSendGuard(), []);
  const room = useRef(roomId);
  room.current = roomId;

  useEffect(() => {
    setTarget(null);
    setSending(false);
    setStartError(null);
    setVoting(null);
    setVoteError(null);
    setAnnounce(null);
    setEndingId(null);
    setEndError(null);
  }, [roomId]);

  // One timer to the next deadline. Only the end of the own mute asks the server again, so a lapsed vote does not make
  // every open browser load in the same second.
  useEffect(() => {
    const at = nextDeadline(view);
    if (at === null) return;
    let t: number;
    const arm = () => {
      t = window.setTimeout(
        () => {
          const next = expireMute();
          if (next === view) arm();
          else if (view?.mine && !next?.mine) void refreshNow();
        },
        Math.max(0, at - Date.now()) + 20,
      );
    };
    arm();
    return () => window.clearTimeout(t);
  }, [view, expireMute, refreshNow]);

  const before = useRef<{ roomId: string | null; view: MuteView | null }>({ roomId, view });
  useEffect(() => {
    const prev = before.current.roomId === roomId ? before.current.view : null;
    before.current = { roomId, view };
    const news = muteNews(prev, view, ownId);
    if (chatOpen && news.length > 0) {
      const now = Date.now();
      setAnnounce(news.map((n) => newsText(n, now)).join(" "));
    }
  }, [roomId, view, ownId, chatOpen]);
  useEffect(() => {
    if (!chatOpen) setAnnounce(null);
  }, [chatOpen]);

  const onStart = useCallback(() => {
    if (roomId === null || !target) return;
    void guard.run(async () => {
      setSending(true);
      setStartError(null);
      const r = await api.startMuteVote(roomId, target.messageId);
      if (room.current !== roomId) return;
      setSending(false);
      if (r.ok) {
        setTarget(null);
        applyMuteVote(r.value.mute);
      } else {
        setStartError(r.code);
        if (!STALE_AFTER.has(r.code)) return;
      }
      void refreshNow();
    });
  }, [api, roomId, target, guard, applyMuteVote, refreshNow]);

  const onVote = useCallback(
    (voteId: string, side: MuteSide) => {
      if (roomId === null) return;
      void guard.run(async () => {
        setVoting({ id: voteId, side });
        setVoteError(null);
        const send = side === "agree" ? api.agreeMuteVote : api.declineMuteVote;
        const r = await send(roomId, voteId);
        if (room.current !== roomId) return;
        setVoting(null);
        if (r.ok) applyMuteVote(r.value.mute);
        // The vote is over, or its person has left.
        else if (r.code === "mute_vote_closed" || r.code === "not_found") dropMuteVote(voteId);
        // The refetch turns the composer muted, which says it.
        else if (r.code !== "chat_muted") {
          setVoteError({ voteId, code: r.code });
          if (!STALE_AFTER.has(r.code)) return;
        }
        void refreshNow();
      });
    },
    [api, roomId, guard, applyMuteVote, dropMuteVote, refreshNow],
  );

  const onEnd = useCallback(
    (memberId: string, displayName: string) => {
      if (roomId === null) return;
      void guard.run(async () => {
        setEndingId(memberId);
        setEndError(null);
        const r = await api.endMute(memberId);
        if (room.current !== roomId) return;
        setEndingId(null);
        // `ended: false` and an unknown member leave the same: no mute here.
        if (r.ok || r.code === "not_found") {
          const own = memberId === ownId;
          dropMuted(memberId, own);
          // The end of the own mute is told by the view's news.
          if (r.ok && !own && open.current)
            setAnnounce(chatCopy.mute.newsUnmuted(name(displayName)));
          void refreshNow();
        } else {
          setEndError({ memberId, code: r.code });
        }
      });
    },
    [api, roomId, ownId, guard, dropMuted, refreshNow],
  );

  const onAsk = useCallback((next: MuteTarget) => {
    setStartError(null);
    setTarget(next);
  }, []);
  const onClose = useCallback(() => setTarget(null), []);

  if (!view) return undefined;
  return {
    view,
    ownId,
    dialog: target && { target, sending, errorCode: startError },
    onAsk,
    onClose,
    onStart,
    voting,
    voteError,
    onVote,
    announce,
    end: canEnd ? { busyId: endingId, error: endError, onEnd } : undefined,
  };
}
