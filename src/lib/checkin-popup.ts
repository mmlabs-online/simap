import type { CheckinInputs } from "@/lib/checkin-room";
import type { MyPresenceDto, MyPresenceResponse } from "@/lib/presence/types";
import { workDateUtc7 } from "@/lib/presence/work-date";

export type Load = "loading" | "ready" | "error";

/**
 * PRE-02: whether the member checked in at all on the response's work date (UTC+7, D79), from any source: an active
 * check-in, or a check-in today that has since been checked out (Ming 2026-12-02).
 */
export function checkedInToday(data: MyPresenceResponse | null): boolean {
  if (!data) return false;
  if (data.presence) return true;
  return data.recent.some((r) => {
    const t = new Date(r.lastCheckedInAt);
    return !Number.isNaN(t.getTime()) && workDateUtc7(t) === data.workDate;
  });
}

/** PRE-02: the card opens on arrival only for a member with a seat who has not checked in at all today (any source), also on a `?room=`/`?seat=` link (D109). */
export function autoOpen(input: {
  seats: Load;
  seatCount: number;
  presence: Load;
  active: MyPresenceDto | null;
  /** `checkedInToday`: also true after a check-out today. */
  today: boolean;
}): boolean {
  return (
    input.seats === "ready" &&
    input.presence === "ready" &&
    input.active === null &&
    !input.today &&
    input.seatCount > 0
  );
}

/**
 * PRE-02 (D109): the URL carries a link (`?room=` naming the shown room, or `?seat=`) that the welcome card must keep,
 * so the card's room pick must not rewrite the URL.
 */
export function hasViewLink(input: {
  requested: string | null;
  shownCode: string | null;
  openCode: string | null;
}): boolean {
  return (
    (input.requested !== null && input.requested === input.shownCode) || input.openCode !== null
  );
}

export type PopupPhase = "pending" | "open" | "closed";
export type PopupEvent = "auto" | "skip" | "justLook" | "checkedIn";

/** Once per page load: `auto` and `skip` act only on `pending`, so a later check-out never reopens the popup. */
export function popupReducer(phase: PopupPhase, event: PopupEvent): PopupPhase {
  switch (event) {
    case "auto":
      return phase === "pending" ? "open" : phase;
    case "skip":
      return phase === "pending" ? "closed" : phase;
    case "justLook":
    case "checkedIn":
      return phase === "open" ? "closed" : phase;
  }
}

export type PopupSeatRoom = {
  roomId: string;
  code: string;
  name: string;
  seatCode: string;
  /** Members checked in now, null when unknown. */
  count: number | null;
  /** The member's last check-in to this room (ISO), null = never. */
  lastCheckedInAt: string | null;
};
export type PopupLockedRoom = { roomId: string; code: string; name: string };

/**
 * The popup rows. Seat rooms: most recent check-in first, then never-visited by code (as `firstRoom`); the seat
 * shown is the lowest `seq` in the room (D77). Locked: rooms without a seat, by code.
 */
export function popupRooms(input: {
  rooms: readonly { id: string; code: string; name: string }[];
  seats: readonly { roomId: string; roomCode: string; code: string; seq: number }[];
  recent: readonly { roomId: string; lastCheckedInAt: string }[];
  counts: Readonly<Record<string, number | null>>;
}): { seatRooms: PopupSeatRoom[]; locked: PopupLockedRoom[] } {
  const lowest = new Map<string, { roomCode: string; code: string; seq: number }>();
  for (const s of input.seats) {
    const cur = lowest.get(s.roomId);
    if (cur === undefined || s.seq < cur.seq) {
      lowest.set(s.roomId, { roomCode: s.roomCode, code: s.code, seq: s.seq });
    }
  }
  const last = new Map<string, { at: string; time: number }>();
  for (const r of input.recent) {
    const time = Date.parse(r.lastCheckedInAt);
    if (Number.isNaN(time)) continue;
    const cur = last.get(r.roomId);
    if (cur === undefined || time > cur.time) last.set(r.roomId, { at: r.lastCheckedInAt, time });
  }
  const nameOf = new Map(input.rooms.map((r) => [r.id, r.name]));

  const seatRooms: PopupSeatRoom[] = [...lowest].map(([roomId, s]) => ({
    roomId,
    code: s.roomCode,
    name: nameOf.get(roomId) ?? "",
    seatCode: s.code,
    count: input.counts[roomId] ?? null,
    lastCheckedInAt: last.get(roomId)?.at ?? null,
  }));
  const time = (r: PopupSeatRoom) =>
    r.lastCheckedInAt === null ? -1 : Date.parse(r.lastCheckedInAt);
  seatRooms.sort((a, b) => time(b) - time(a) || a.code.localeCompare(b.code));

  const locked = input.rooms
    .filter((r) => !lowest.has(r.id))
    .map((r) => ({ roomId: r.id, code: r.code, name: r.name }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return { seatRooms, locked };
}

/** The radio selected on open: the shown room when it is a seat room, else the first seat row. */
export function initialSelection(
  seatRooms: readonly { code: string }[],
  shownCode: string | null,
): string | null {
  if (shownCode !== null && seatRooms.some((r) => r.code === shownCode)) return shownCode;
  return seatRooms[0]?.code ?? null;
}

export type WelcomeRoom = {
  roomId: string;
  code: string;
  name: string;
  /** Null for a lobby (no seat, PRE-16). */
  seatCode: string | null;
};

/** The welcome card rows (PRE-02): the member's seat rooms first, then every open lobby by code. */
export function welcomeRooms(
  seatRooms: readonly PopupSeatRoom[],
  lobbies: readonly { roomId: string; code: string; name: string }[],
): WelcomeRoom[] {
  const lobbyRows = lobbies
    .map((l) => ({ roomId: l.roomId, code: l.code, name: l.name, seatCode: null }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return [
    ...seatRooms.map((r) => ({
      roomId: r.roomId,
      code: r.code,
      name: r.name,
      seatCode: r.seatCode,
    })),
    ...lobbyRows,
  ];
}

export type ButtonAction =
  | { kind: "hidden" }
  | { kind: "retry" }
  | { kind: "checkout" }
  | { kind: "checkin"; roomId: string }
  | { kind: "move"; roomId: string; name: string };

type NamedRoom = { roomId: string; code: string; name: string };

/**
 * The floating button (PRE-01, PRE-16): a check-in in a room where the member has a seat and in every open lobby; a
 * move into a lobby, or from a lobby into a seat room; otherwise a check-out. Never a check-in against unknown presence.
 */
export function buttonAction(input: {
  presence: Load;
  active: MyPresenceDto | null;
  /** Rooms where the member holds a seat. */
  seatRooms: readonly NamedRoom[];
  /** Open lobbies. */
  lobbies: readonly NamedRoom[];
  shownCode: string | null;
}): ButtonAction {
  if (input.presence === "loading") return { kind: "hidden" };
  const shownSeat = input.seatRooms.find((r) => r.code === input.shownCode);
  const shownLobby = input.lobbies.find((r) => r.code === input.shownCode);
  if (input.presence === "error") {
    return shownSeat || shownLobby ? { kind: "retry" } : { kind: "hidden" };
  }
  if (input.active === null) {
    const target = shownLobby ?? shownSeat;
    return target ? { kind: "checkin", roomId: target.roomId } : { kind: "hidden" };
  }
  if (input.active.roomCode === input.shownCode) return { kind: "checkout" };
  const target = shownLobby ?? (input.active.seatId === null ? shownSeat : undefined);
  return target ? { kind: "move", roomId: target.roomId, name: target.name } : { kind: "checkout" };
}

/** What the flow does with a move answer (PRE-16 *Move room*). 409 means already in that room, so nothing is wrong. */
export function moveRoomOutcome(result: { ok: true } | { ok: false; code: string }): {
  apply: boolean;
  refreshPresence: boolean;
  reloadSeats: boolean;
  errorCode: string | null;
} {
  if (result.ok) {
    return { apply: true, refreshPresence: false, reloadSeats: false, errorCode: null };
  }
  if (result.code === "already_checked_in") {
    return { apply: false, refreshPresence: true, reloadSeats: false, errorCode: null };
  }
  return {
    apply: false,
    refreshPresence: result.code === "not_checked_in",
    reloadSeats: result.code === "no_seat_in_room",
    errorCode: result.code,
  };
}

/** What the flow does with a check-in answer. 409 means the member is checked in, so the popup closes. */
export function checkInOutcome(result: { ok: true } | { ok: false; code: string }): {
  close: boolean;
  refreshPresence: boolean;
  reloadSeats: boolean;
  errorCode: string | null;
} {
  if (result.ok) {
    return { close: true, refreshPresence: false, reloadSeats: false, errorCode: null };
  }
  if (result.code === "already_checked_in") {
    return { close: true, refreshPresence: true, reloadSeats: false, errorCode: null };
  }
  return {
    close: false,
    refreshPresence: false,
    reloadSeats: result.code === "no_seat_in_room",
    errorCode: result.code,
  };
}

/** The presence inputs of `firstRoom` (PRE-01); empty when presence is not loaded. */
export function firstRoomInputs(
  data: MyPresenceResponse | null,
): Pick<CheckinInputs, "activeCheckinRoom" | "recentCheckins"> {
  return {
    activeCheckinRoom: data?.presence?.roomCode ?? null,
    recentCheckins: (data?.recent ?? []).map((r) => ({
      roomCode: r.roomCode,
      at: r.lastCheckedInAt,
    })),
  };
}
