import { endOfWorkDate, workDateUtc7 } from "@/lib/presence/work-date";

export const SEAT_HISTORY_RANGES = [30, 90, 365] as const;
export type SeatHistoryRange = (typeof SEAT_HISTORY_RANGES)[number];

/** One UTC+7 day. total/assigned are both null (no data) or both numbers. */
export type SeatHistoryDay = {
  day: string; // YYYY-MM-DD, UTC+7 (D35)
  total: number | null;
  assigned: number | null;
  disabled?: true; // room scope only: the room is disabled at that day's end; then total = assigned = 0
};

export type SeatHistoryScope =
  | { kind: "org" }
  | { kind: "room"; roomId: string; roomCode: string; roomName: string };

export type SeatHistoryDto = {
  range: SeatHistoryRange;
  scope: SeatHistoryScope;
  from: string; // first day, inclusive (UTC+7) = to - (range - 1)
  to: string; // last day, inclusive = today (UTC+7)
  firstDataDay: string | null; // UTC+7 day of the org's first audit row (any action); null = no audit rows
  generatedAt: string; // ISO instant of `now`; today's point is "as of now"
  days: SeatHistoryDay[]; // dense, oldest first, length === range
};

/** The audit actions the replay reads (DSH-03, D123/D124). */
export const SEAT_HISTORY_ACTIONS = [
  "seat.create",
  "seat.delete",
  "seat.assign",
  "seat.replace",
  "seat.unassign",
  "seat.release",
  "room.create",
  "room.update",
  "room.delete",
  "room.disable",
  "room.enable",
  "member.deactivate",
] as const;

/** One audit row, reduced to what the replay needs. `atUs` is the epoch in microseconds. */
export type SeatHistoryEvent = {
  id: string;
  action: string;
  entityId: string | null;
  atUs: number;
  code: string | null;
  roomId: string | null;
  room: string | null;
  memberId: string | null;
  from: string | null;
  to: string | null;
  released: boolean;
};

/** Live rows used to resolve rooms of seats whose audit rows carry no room id. */
export type SeatHistoryHints = {
  seatRoom: ReadonlyMap<string, string>;
  rooms: readonly { id: string; code: string }[];
};

/** Same-timestamp order inside one transaction; the handlers are idempotent so the rest is order-free. */
export const ACTION_RANK: Readonly<Record<string, number>> = {
  "room.create": 0,
  "room.update": 1,
  "seat.create": 2,
  "seat.assign": 3,
  "seat.replace": 3,
  "seat.unassign": 4,
  "seat.release": 4,
  "seat.delete": 5,
  "room.delete": 6,
  "member.deactivate": 7,
  "room.disable": 8,
  "room.enable": 8,
};

export type BuildSeatHistoryInput = {
  nowMs: number;
  range: SeatHistoryRange;
  scope: SeatHistoryScope;
  firstAuditAtUs: number | null;
  hints: SeatHistoryHints;
};

type Seat = { roomId: string | null; occupant: string | null };
type Room = { code: string | null; disabled: boolean };

const DAY_MS = 24 * 3600_000;

const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

const dayOfUs = (us: number): string => workDateUtc7(new Date(Math.floor(us / 1000)));

/** Replays audit rows into a dense per-day series of seats (total) and occupied seats (assigned), UTC+7 days. */
export function buildSeatHistory(
  events: readonly SeatHistoryEvent[],
  input: BuildSeatHistoryInput,
): SeatHistoryDto {
  const { nowMs, range, scope, hints } = input;
  const sorted = [...events].sort(
    (a, b) =>
      a.atUs - b.atUs ||
      (ACTION_RANK[a.action] ?? 99) - (ACTION_RANK[b.action] ?? 99) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const to = workDateUtc7(new Date(nowMs));
  const from = addDays(to, -(range - 1));
  const firstDataDay = input.firstAuditAtUs === null ? null : dayOfUs(input.firstAuditAtUs);
  const roomId = scope.kind === "room" ? scope.roomId : null;
  const roomCreate = roomId
    ? sorted.find((e) => e.action === "room.create" && e.entityId === roomId)
    : undefined;
  const roomFirstDay = roomCreate ? dayOfUs(roomCreate.atUs) : null;

  const liveCode = new Map(hints.rooms.map((r) => [r.id, r.code]));
  const seats = new Map<string, Seat>();
  const rooms = new Map<string, Room>();
  const codeToRoom = new Map<string, string>();

  const room = (id: string): Room => {
    let r = rooms.get(id);
    if (!r) rooms.set(id, (r = { code: liveCode.get(id) ?? null, disabled: false }));
    return r;
  };
  const resolveRoom = (e: SeatHistoryEvent, seatId: string): string | null =>
    e.roomId ?? hints.seatRoom.get(seatId) ?? (e.room ? (codeToRoom.get(e.room) ?? null) : null);

  const apply = (e: SeatHistoryEvent): void => {
    const id = e.entityId;
    if (id === null) return;
    switch (e.action) {
      case "room.create": {
        const code = e.code ?? liveCode.get(id) ?? null;
        rooms.set(id, { code, disabled: false });
        if (code) codeToRoom.set(code, id);
        break;
      }
      case "room.update": {
        if (e.from && e.to) {
          if (codeToRoom.get(e.from) === id) codeToRoom.delete(e.from);
          codeToRoom.set(e.to, id);
          room(id).code = e.to;
        }
        break;
      }
      case "room.delete": {
        for (const [sid, s] of seats) if (s.roomId === id) seats.delete(sid);
        const code = rooms.get(id)?.code ?? e.code;
        rooms.delete(id);
        if (code && codeToRoom.get(code) === id) codeToRoom.delete(code);
        break;
      }
      case "seat.create":
        if (!seats.has(id)) seats.set(id, { roomId: resolveRoom(e, id), occupant: null });
        break;
      case "seat.assign":
      case "seat.replace": {
        const s = seats.get(id);
        if (s) s.occupant = e.memberId;
        else seats.set(id, { roomId: resolveRoom(e, id), occupant: e.memberId });
        break;
      }
      case "seat.unassign":
      case "seat.release": {
        const s = seats.get(id);
        if (s) s.occupant = null;
        break;
      }
      case "seat.delete":
        seats.delete(id);
        break;
      case "member.deactivate":
        if (e.released) for (const s of seats.values()) if (s.occupant === id) s.occupant = null;
        break;
      case "room.disable":
        room(id).disabled = true;
        break;
      case "room.enable":
        room(id).disabled = false;
        break;
    }
  };

  const days: SeatHistoryDay[] = [];
  let next = 0;
  for (let i = 0; i < range; i++) {
    const day = addDays(from, i);
    const last = i === range - 1;
    // Today is "as of now": every remaining row counts, including rows stamped after `now` (clock skew).
    const limitUs = last ? Infinity : endOfWorkDate(day) * 1000;
    while (next < sorted.length && sorted[next]!.atUs < limitUs) apply(sorted[next++]!);

    if (
      firstDataDay === null ||
      day < firstDataDay ||
      (roomFirstDay !== null && day < roomFirstDay)
    ) {
      days.push({ day, total: null, assigned: null });
      continue;
    }
    if (roomId !== null) {
      if (rooms.get(roomId)?.disabled) {
        days.push({ day, total: 0, assigned: 0, disabled: true });
        continue;
      }
      let total = 0;
      let assigned = 0;
      for (const s of seats.values()) {
        if (s.roomId !== roomId) continue;
        total++;
        if (s.occupant !== null) assigned++;
      }
      days.push({ day, total, assigned });
      continue;
    }
    let total = 0;
    let assigned = 0;
    for (const s of seats.values()) {
      if (s.roomId !== null && rooms.get(s.roomId)?.disabled) continue;
      total++;
      if (s.occupant !== null) assigned++;
    }
    days.push({ day, total, assigned });
  }

  return {
    range,
    scope,
    from,
    to,
    firstDataDay,
    generatedAt: new Date(nowMs).toISOString(),
    days,
  };
}
