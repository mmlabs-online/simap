"use client";

import { useEffect, useMemo, useState } from "react";
import type { MentionableMember } from "@/lib/chat/types";
import { matchesName, seatRows, type FindRow, type FoundLobby } from "@/lib/find-colleague";
import type { SeatHit } from "@/lib/search/types";
import type { ApiFetch } from "@/lib/api/fetch";
import { createSearchApi } from "../search/search-api";
import { createChatApi } from "./chat-api";
import type { PresenceApi } from "./presence-api";

const DEBOUNCE_MS = 150;

export type FindStatus = "idle" | "loading" | "ready" | "error";
type State = { key: string; status: FindStatus; rows: FindRow<MentionableMember>[] };

/**
 * PRE-12: members by name (`/api/chat/mentionable`), their seats (`/api/search?kind=seat`) and today's presence of
 * each seat's room and of each open lobby. Debounced, with a stale-answer guard; a failed read gives status "error", never a throw.
 */
export function useFindColleague(
  apiFetch: ApiFetch,
  presenceApi: PresenceApi,
  query: string,
  lobbies: readonly FoundLobby[] = [],
) {
  const chat = useMemo(() => createChatApi(apiFetch), [apiFetch]);
  const search = useMemo(() => createSearchApi(apiFetch), [apiFetch]);
  const q = query.trim();
  // Keyed by value so a re-render with the same lobbies does not search again.
  const lobbyKey = lobbies.map((l) => `${l.roomId}|${l.roomCode}|${l.name}`).join("\n");
  const [state, setState] = useState<State>({ key: "", status: "idle", rows: [] });

  useEffect(() => {
    if (q === "") return;
    let stale = false;
    const ctl = new AbortController();
    const timer = window.setTimeout(async () => {
      const done = (status: FindStatus, rows: FindRow<MentionableMember>[] = []) => {
        if (!stale) setState({ key: q, status, rows });
      };
      const found = await chat.mentionable(q, ctl.signal);
      if (!found.ok) return done("error");
      const members = found.value.filter((m) => matchesName(q, m.displayName));
      const seatReads = await Promise.all(members.map((m) => search.searchSeats(m.displayName)));
      if (seatReads.some((r) => !r.ok)) return done("error");
      const seatHits: SeatHit[] = seatReads.flatMap((r) => (r.ok ? r.value.items : []));
      const own = new Set(members.map((m) => m.id));
      const mine = seatHits.filter((h) => h.occupant && own.has(h.occupant.id));
      const roomIds = [...new Set([...mine.map((h) => h.roomId), ...lobbies.map((l) => l.roomId)])];
      const rooms = await Promise.all(roomIds.map((id) => presenceApi.room(id)));
      if (rooms.some((r) => !r.ok)) return done("error");
      const presence = rooms.flatMap((r) =>
        r.ok ? r.value.members.map((m) => ({ ...m, roomId: r.value.roomId })) : [],
      );
      done("ready", seatRows({ members, seatHits: mine, presence, lobbies }));
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      ctl.abort();
      window.clearTimeout(timer);
    };
  }, [q, chat, search, presenceApi, lobbyKey]);

  if (q === "") return { status: "idle" as FindStatus, rows: [] as FindRow<MentionableMember>[] };
  if (state.key !== q) return { status: "loading" as FindStatus, rows: state.rows };
  return { status: state.status, rows: state.rows };
}
