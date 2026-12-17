import "server-only";
import {
  decideCheckIn,
  decideLobbyCheckIn,
  decideMove,
  decideMoveRoom,
  decideProviderCheckIn,
  decideProviderTarget,
  type ActiveRef,
} from "@/lib/presence/rules";
import { toStatus } from "@/lib/presence/status";
import type { MyPresenceDto, MyPresenceResponse } from "@/lib/presence/types";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { ProviderCheckInInput } from "@/lib/validate/provider-checkin";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { beforeCutoff } from "@/lib/points/auto";
import { grantAuto } from "@/server/points/auto";
import { signalRoomLocal } from "@/server/realtime";
import { notifyRoom } from "@/server/realtime/notify";
import { getPositions, type Positions } from "@/server/realtime/positions";
import { lobbySpawn } from "./spawn";
import { ACTIVE_COLUMNS, activeWhere, CHECKED_IN_AT, PRESENCE_FROM } from "./sql";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type Db = TxPool & Query;

export type Refusal = {
  ok: false;
  status: 404 | 409 | 422;
  code:
    | "not_found"
    | "already_checked_in"
    | "not_checked_in"
    | "no_seat_in_room"
    | "seat_not_yours"
    | "no_linked_member"
    | "member_not_assignable"
    | "room_disabled"
    | "lobby_no_space"
    | "not_allowed";
  /** Code of the room the member is checked in to (409 `already_checked_in`). */
  room?: string;
};
export type Result<T> = { ok: true; value: T } | Refusal;

const refusal = (status: Refusal["status"], code: Refusal["code"], room?: string): Refusal =>
  room === undefined ? { ok: false, status, code } : { ok: false, status, code, room };

/** Thrown inside a transaction to roll it back and answer with a domain refusal. */
class Abort extends Error {
  constructor(readonly refusal: Refusal) {
    super("abort");
  }
}

async function inTx<T>(pool: Db, fn: (c: TxClient) => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await withTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}

type ActiveRow = {
  id: string;
  seat_id: string | null;
  room_id: string;
  seat_code: string | null;
  room_code: string;
  checked_in_at: string;
  source: MyPresenceDto["source"];
  status_key: string | null;
};

const toDto = (r: ActiveRow): MyPresenceDto => ({
  roomId: r.room_id,
  roomCode: r.room_code,
  seatId: r.seat_id,
  seatCode: r.seat_code,
  checkedInAt: r.checked_in_at,
  source: r.source,
  status: toStatus(r.status_key),
});

const ref = (r: ActiveRow | undefined): ActiveRef | null =>
  r ? { roomId: r.room_id, seatId: r.seat_id } : null;

/**
 * Locks the caller's member row `for no key update`: it serialises one member's presence writes (and an `apiFetch`
 * re-send), waits for `deactivateMember`'s `for update`, and does not block the seat FK checks. Presence rows are
 * always locked last (rooms.ts lock order).
 */
async function lockOwnMember(
  c: Query,
  scope: OrgScope,
  sub: string,
  requireActive: boolean,
  allowMissing?: false,
): Promise<string>;
async function lockOwnMember(
  c: Query,
  scope: OrgScope,
  sub: string,
  requireActive: boolean,
  allowMissing: true,
): Promise<string | null>;
async function lockOwnMember(
  c: Query,
  scope: OrgScope,
  sub: string,
  requireActive: boolean,
  allowMissing = false,
) {
  const { rows } = await orgQuery<{ id: string; status: string }>(
    c,
    scope,
    "select id, status from members where org_id = $1 and sub = $2 for no key update",
    [sub],
  );
  if (!rows[0]) {
    if (allowMissing) return null;
    throw new Abort(refusal(422, "no_linked_member"));
  }
  if (requireActive && rows[0].status !== "active") {
    throw new Abort(refusal(422, "member_not_assignable"));
  }
  return rows[0].id;
}

async function loadActive(
  c: Query,
  scope: OrgScope,
  memberId: string,
  today: string,
): Promise<ActiveRow | undefined> {
  const { rows } = await orgQuery<ActiveRow>(
    c,
    scope,
    `select ${ACTIVE_COLUMNS} from ${PRESENCE_FROM}
     where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")}`,
    [memberId, today],
  );
  return rows[0];
}

/** The member's lowest seat (by seq) in a room, locked `for share` (D77). */
async function lowestSeat(c: Query, scope: OrgScope, roomId: string, memberId: string) {
  const { rows } = await orgQuery<{ id: string; code: string }>(
    c,
    scope,
    `select id, code from seats where org_id = $1 and room_id = $2 and occupant_id = $3
     order by seq limit 1 for share`,
    [roomId, memberId],
  );
  return rows[0];
}

async function todayRow(c: Query, scope: OrgScope, memberId: string, today: string) {
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from presence where org_id = $1 and member_id = $2 and work_date = $3::date",
    [memberId, today],
  );
  return rows[0];
}

/** Inserts today's row, or reopens `reopenId` (D81); returns the presence id. `source` is a bound parameter. */
async function writeCheckIn(
  c: Query,
  scope: OrgScope,
  i: {
    reopenId: string | null;
    memberId: string;
    roomId: string;
    seatId: string | null;
    today: string;
    at: Date;
    source: "self" | "provider";
  },
): Promise<string> {
  if (i.reopenId !== null) {
    await orgQuery(
      c,
      scope,
      `update presence set room_id = $6, seat_id = $3, source = $5, checked_in_at = $4::timestamptz,
         checked_out_at = null, checked_out_by = null, status_key = null, updated_at = now()
       where org_id = $1 and id = $2`,
      [i.reopenId, i.seatId, i.at.toISOString(), i.source, i.roomId],
    );
    return i.reopenId;
  }
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    `insert into presence (org_id, member_id, room_id, seat_id, work_date, checked_in_at, source)
     select o.org_id, $2::uuid, $7::uuid, $3::uuid, $4::date, $5::timestamptz, $6::text
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid returning id`,
    [i.memberId, i.seatId, i.today, i.at.toISOString(), i.source, i.roomId],
  );
  return rows[0]!.id;
}

/** PRE-03: check in to a room by the member's lowest seat there (D77); same room again is a no-op; reopen on D81. */
export function checkIn(
  db: Db,
  scope: OrgScope,
  sub: string,
  roomId: string,
  now: Date = new Date(),
  access: "member" | "super_admin" = "member",
): Promise<Result<MyPresenceDto>> {
  const today = workDateUtc7(now);
  return inTx(db, async (c) => {
    const memberId =
      access === "super_admin" ? null : await lockOwnMember(c, scope, sub, true, true);
    const { rows: room } = await orgQuery<{
      id: string;
      code: string;
      disabled: boolean;
      lobby: boolean;
    }>(
      c,
      scope,
      `select id, code, disabled_at is not null as disabled, lobby from rooms
       where org_id = $1 and id = $2 for share`,
      [roomId],
    );
    if (!room[0]) throw new Abort(refusal(404, "not_found"));
    // PRE-16 / D86: no member row (the super-admin) cannot check in to a lobby; a seat room keeps `no_linked_member`.
    if (memberId === null) {
      throw new Abort(refusal(422, room[0].lobby ? "not_allowed" : "no_linked_member"));
    }
    if (room[0].disabled) throw new Abort(refusal(422, "room_disabled"));
    const active = await loadActive(c, scope, memberId, today);
    if (room[0].lobby) {
      const today_ = await todayRow(c, scope, memberId, today);
      const canStand = active ? true : (await lobbySpawn(c, scope, sub, roomId, memberId)) !== null;
      const decision = decideLobbyCheckIn({
        active: ref(active),
        roomId,
        todayRowExists: today_ !== undefined,
        canStand,
      });
      if (decision === "same") return toDto(active!);
      if (decision === "refuse_other_room") {
        throw new Abort(refusal(409, "already_checked_in", active!.room_code));
      }
      if (decision === "refuse_no_space") throw new Abort(refusal(409, "lobby_no_space"));
      return finishCheckIn(c, scope, sub, now, today, {
        memberId,
        roomId,
        roomCode: room[0].code,
        seat: null,
        reopenId: decision === "reopen" ? today_!.id : null,
      });
    }
    const seat = await lowestSeat(c, scope, roomId, memberId);
    const today_ = await todayRow(c, scope, memberId, today);
    const decision = decideCheckIn({
      active: ref(active),
      roomId,
      todayRowExists: today_ !== undefined,
      lowestSeatId: seat?.id ?? null,
    });
    if (decision === "same") return toDto(active!);
    if (decision === "refuse_other_room") {
      throw new Abort(refusal(409, "already_checked_in", active!.room_code));
    }
    if (decision === "refuse_no_seat") throw new Abort(refusal(422, "no_seat_in_room"));
    return finishCheckIn(c, scope, sub, now, today, {
      memberId,
      roomId,
      roomCode: room[0].code,
      seat: { id: seat!.id, code: seat!.code },
      reopenId: decision === "reopen" ? today_!.id : null,
    });
  });
}

/** Writes a self check-in (seat or lobby), audits it, signals the room and grants the PTS-04 points on an insert. */
async function finishCheckIn(
  c: TxClient,
  scope: OrgScope,
  sub: string,
  now: Date,
  today: string,
  i: {
    memberId: string;
    roomId: string;
    roomCode: string;
    seat: { id: string; code: string } | null;
    reopenId: string | null;
  },
): Promise<MyPresenceDto> {
  const id = await writeCheckIn(c, scope, {
    reopenId: i.reopenId,
    memberId: i.memberId,
    roomId: i.roomId,
    seatId: i.seat?.id ?? null,
    today,
    at: now,
    source: "self",
  });
  await writeAudit(c, scope, {
    actorSub: sub,
    action: "presence.check_in",
    entity: "presence",
    entityId: id,
    meta: { room: i.roomCode, seat: i.seat?.code ?? null, reopened: i.reopenId !== null },
  });
  await notifyRoom(c, scope, i.roomId, "presence");
  if (i.reopenId === null) {
    await grantAuto(c, scope, { memberId: i.memberId, source: "checkin", ref: today });
    await grantAuto(c, scope, {
      memberId: i.memberId,
      source: "checkin_early",
      ref: today,
      when: (s) => beforeCutoff(now, s.checkinCutoffMinutes),
    });
  }
  return toDto((await loadActive(c, scope, i.memberId, today))!);
}

export type ProviderOutcome =
  | "applied"
  | "skip_active"
  | "skip_today_row"
  | "skip_no_seat"
  | "unknown_member"
  | "ambiguous_member"
  | "inactive_member"
  | "unknown_room"
  | "skip_room_disabled";

/**
 * PRE-04 / G1: records one provider check-in (source `provider`) for a member of the caller's org. It only inserts:
 * an active check-in of any source, or a row already written today, leaves everything unchanged. Skips write nothing.
 * The audit actor is the member's own sub (G4); no email or name goes into the audit.
 */
export async function applyProviderCheckIn(
  db: Db,
  scope: OrgScope,
  item: ProviderCheckInInput,
  at: Date,
  now: Date,
  provider: string,
): Promise<ProviderOutcome> {
  const today = workDateUtc7(now);
  const r = await inTx(db, async (c): Promise<ProviderOutcome> => {
    const { rows: found } = await orgQuery<{ id: string }>(
      c,
      scope,
      item.member.kind === "sub"
        ? "select id from members where org_id = $1 and sub = $2 limit 2"
        : "select id from members where org_id = $1 and lower(email) = lower($2) limit 2",
      [item.member.value],
    );
    if (found.length === 0) return "unknown_member";
    if (found.length > 1) return "ambiguous_member";
    const { rows: locked } = await orgQuery<{ id: string; sub: string; status: string }>(
      c,
      scope,
      "select id, sub, status from members where org_id = $1 and id = $2 for no key update",
      [found[0]!.id],
    );
    if (!locked[0]) return "unknown_member";
    if (locked[0].status !== "active") return "inactive_member";
    const memberId = locked[0].id;
    const { rows: room } = await orgQuery<{
      id: string;
      code: string;
      disabled: boolean;
      lobby: boolean;
    }>(
      c,
      scope,
      `select id, code, disabled_at is not null as disabled, lobby from rooms
       where org_id = $1 and code = $2 for share`,
      [item.roomCode],
    );
    if (!room[0]) return "unknown_room";
    if (room[0].disabled) return "skip_room_disabled";
    const active = await loadActive(c, scope, memberId, today);
    const today_ = active ? undefined : await todayRow(c, scope, memberId, today);
    let target: {
      roomId: string;
      roomCode: string;
      seat: { id: string; code: string } | null;
    } | null = null;
    if (!active && !today_) {
      // Resolved lazily in the order of `decideProviderTarget`; an active member costs no layout read.
      const named = room[0];
      const seat = named.lobby ? undefined : await lowestSeat(c, scope, named.id, memberId);
      const seatAnywhere =
        named.lobby || seat
          ? true
          : (
              await orgQuery<{ x: boolean }>(
                c,
                scope,
                "select exists(select 1 from seats where org_id = $1 and occupant_id = $2) as x",
                [memberId],
              )
            ).rows[0]!.x;
      const kind = decideProviderTarget({
        namedLobby: named.lobby,
        lowestSeatId: seat?.id ?? null,
        seatAnywhere,
      });
      if (kind === "named_seat") {
        target = { roomId: named.id, roomCode: named.code, seat: seat! };
      } else {
        let lobby: { id: string; code: string } | undefined =
          kind === "named_lobby" ? named : undefined;
        if (kind === "fallback_lobby") {
          lobby = (
            await orgQuery<{ id: string; code: string }>(
              c,
              scope,
              `select id, code from rooms where org_id = $1 and lobby and disabled_at is null
               order by code limit 1 for share`,
              [],
            )
          ).rows[0];
        }
        if (lobby && (await lobbySpawn(c, scope, locked[0].sub, lobby.id, memberId)) !== null) {
          target = { roomId: lobby.id, roomCode: lobby.code, seat: null };
        }
      }
    }
    const decision = decideProviderCheckIn({
      active: ref(active),
      todayRowExists: today_ !== undefined,
      hasTarget: target !== null,
    });
    if (decision !== "insert") return decision;
    const id = await writeCheckIn(c, scope, {
      reopenId: null,
      memberId,
      roomId: target!.roomId,
      seatId: target!.seat?.id ?? null,
      today,
      at,
      source: "provider",
    });
    await writeAudit(c, scope, {
      actorSub: locked[0].sub,
      action: "presence.check_in",
      entity: "presence",
      entityId: id,
      meta: {
        room: target!.roomCode,
        seat: target!.seat?.code ?? null,
        reopened: false,
        source: "provider",
        provider,
      },
    });
    await notifyRoom(c, scope, target!.roomId, "presence");
    await grantAuto(c, scope, {
      memberId,
      source: "checkin",
      ref: today,
      when: () => workDateUtc7(at) === today,
    });
    await grantAuto(c, scope, {
      memberId,
      source: "checkin_early",
      ref: today,
      when: (s) => workDateUtc7(at) === today && beforeCutoff(at, s.checkinCutoffMinutes),
    });
    return "applied";
  });
  if (!r.ok) throw new Error("applyProviderCheckIn: unexpected refusal");
  return r.value;
}

/**
 * PRE-16 *Move room*: moves the active check-in between a lobby and a seat room (or lobby to lobby) without checking
 * out. The row keeps its checked-in time and source, no points are paid, and the PRE-09 position is cleared.
 * Lock order: member, both rooms `for share` (one statement, by id), seat, presence row.
 */
export async function moveRoom(
  db: Db,
  scope: OrgScope,
  sub: string,
  roomId: string,
  now: Date = new Date(),
  access: "member" | "super_admin" = "member",
  positions: Positions = getPositions(),
): Promise<Result<MyPresenceDto>> {
  const today = workDateUtc7(now);
  let moved: { memberId: string; fromRoomId: string } | null = null;
  const r = await inTx(db, async (c) => {
    if (access === "super_admin") throw new Abort(refusal(422, "not_allowed"));
    const memberId = await lockOwnMember(c, scope, sub, false, true);
    if (memberId === null) throw new Abort(refusal(422, "not_allowed"));
    const active0 = await loadActive(c, scope, memberId, today);
    const ids = [...new Set([roomId, ...(active0 ? [active0.room_id] : [])])];
    const { rows: rooms } = await orgQuery<{
      id: string;
      code: string;
      lobby: boolean;
      disabled: boolean;
    }>(
      c,
      scope,
      `select id, code, lobby, disabled_at is not null as disabled from rooms
       where org_id = $1 and id = any($2::uuid[]) order by id for share`,
      [ids],
    );
    // A system end (D82) may have committed between the first read and the lock.
    let active = active0 ? await loadActive(c, scope, memberId, today) : undefined;
    if (active && !rooms.some((x) => x.id === active!.room_id)) active = undefined;
    const from = active ? rooms.find((x) => x.id === active!.room_id) : undefined;
    const to = rooms.find((x) => x.id === roomId);
    const decision = decideMoveRoom({
      active: ref(active),
      activeLobby: from?.lobby ?? false,
      roomId,
      target: to ? { lobby: to.lobby, disabled: to.disabled } : null,
    });
    if (decision === "same") return toDto(active!);
    if (decision === "refuse_not_checked_in") throw new Abort(refusal(409, "not_checked_in"));
    if (decision === "refuse_not_found") throw new Abort(refusal(404, "not_found"));
    if (decision === "refuse_disabled") throw new Abort(refusal(422, "room_disabled"));
    if (decision === "refuse_seat_to_seat") {
      throw new Abort(refusal(409, "already_checked_in", active!.room_code));
    }
    let seat: { id: string; code: string } | undefined;
    if (decision === "to_seat_room") {
      seat = await lowestSeat(c, scope, roomId, memberId);
      if (!seat) throw new Abort(refusal(422, "no_seat_in_room"));
    } else if ((await lobbySpawn(c, scope, sub, roomId, memberId)) === null) {
      throw new Abort(refusal(409, "lobby_no_space"));
    }
    const { rows: upd } = await orgQuery<{ id: string }>(
      c,
      scope,
      `update presence set room_id = $3, seat_id = $4, updated_at = now()
       where org_id = $1 and id = $2 and checked_out_at is null returning id`,
      [active!.id, roomId, seat?.id ?? null],
    );
    if (!upd[0]) throw new Abort(refusal(409, "not_checked_in"));
    await writeAudit(c, scope, {
      actorSub: sub,
      action: "presence.move_room",
      entity: "presence",
      entityId: active!.id,
      meta: {
        from: active!.room_code,
        to: to!.code,
        fromSeat: active!.seat_code,
        toSeat: seat?.code ?? null,
      },
    });
    await notifyRoom(c, scope, active!.room_id, "presence");
    await notifyRoom(c, scope, roomId, "presence");
    moved = { memberId, fromRoomId: active!.room_id };
    return toDto((await loadActive(c, scope, memberId, today))!);
  });
  if (r.ok && moved) {
    // After commit (a rollback keeps the position); mirrors `clearAndSignal` in positions.ts.
    const m: { memberId: string; fromRoomId: string } = moved;
    const had = positions.store.get(scope.orgId, m.fromRoomId, m.memberId) !== null;
    positions.store.clear(scope.orgId, m.fromRoomId, m.memberId);
    if (had) signalRoomLocal(scope.orgId, m.fromRoomId, "positions");
  }
  return r;
}

/** Check out; with nothing open today nothing changes and the answer is still 200. */
export function checkOut(
  db: Db,
  scope: OrgScope,
  sub: string,
  now: Date = new Date(),
): Promise<Result<null>> {
  const today = workDateUtc7(now);
  return inTx(db, async (c) => {
    const memberId = await lockOwnMember(c, scope, sub, false);
    const { rows } = await orgQuery<{ id: string; seat_id: string | null; room_id: string }>(
      c,
      scope,
      `update presence
       set checked_out_at = greatest($3::timestamptz, checked_in_at), checked_out_by = 'self', status_key = null, updated_at = now()
       where org_id = $1 and member_id = $2 and work_date = $4::date and checked_out_at is null
       returning id, seat_id, room_id`,
      [memberId, now.toISOString(), today],
    );
    if (rows[0]) {
      const { rows: codes } = await orgQuery<{
        seat_code: string | null;
        room_code: string;
        room_id: string;
      }>(
        c,
        scope,
        `select s.code as seat_code, r.code as room_code, r.id as room_id from rooms r
         left join seats s on s.org_id = r.org_id and s.id = $3
         where r.org_id = $1 and r.id = $2`,
        [rows[0].room_id, rows[0].seat_id],
      );
      await writeAudit(c, scope, {
        actorSub: sub,
        action: "presence.check_out",
        entity: "presence",
        entityId: rows[0].id,
        meta: { room: codes[0]?.room_code, seat: codes[0]?.seat_code },
      });
      if (codes[0]) await notifyRoom(c, scope, codes[0].room_id, "presence");
    }
    return null;
  });
}

/** D77: move to another of the member's own seats in the room of the active check-in. */
export function moveSeat(
  db: Db,
  scope: OrgScope,
  sub: string,
  seatId: string,
  now: Date = new Date(),
): Promise<Result<MyPresenceDto>> {
  const today = workDateUtc7(now);
  type SeatRow = { id: string; room_id: string; occupant_id: string | null };
  const seatsOf = (c: Query, ids: string[], lock: boolean) =>
    orgQuery<SeatRow>(
      c,
      scope,
      `select id, room_id, occupant_id from seats where org_id = $1 and id = any($2::uuid[])
       order by id ${lock ? "for share" : ""}`,
      [ids],
    );
  return inTx(db, async (c) => {
    const memberId = await lockOwnMember(c, scope, sub, false);
    const active = await loadActive(c, scope, memberId, today);
    if (!active || active.seat_id === null) throw new Abort(refusal(409, "not_checked_in"));
    const { rows: lockedRoom } = await orgQuery<{ disabled: boolean }>(
      c,
      scope,
      "select disabled_at is not null as disabled from rooms where org_id = $1 and id = $2 for share",
      [active.room_id],
    );
    if (lockedRoom[0]?.disabled) throw new Abort(refusal(422, "room_disabled"));
    const { rows } = await seatsOf(c, [active.seat_id, seatId], true);
    const old = rows.find((r) => r.id === active.seat_id);
    if (!old || old.occupant_id !== memberId) throw new Abort(refusal(409, "not_checked_in"));
    const t = rows.find((r) => r.id === seatId);
    const decision = decideMove({
      active: ref(active),
      memberId,
      target: t ? { id: t.id, roomId: t.room_id, occupantId: t.occupant_id } : null,
    });
    if (decision === "refuse_not_yours") throw new Abort(refusal(422, "seat_not_yours"));
    if (decision === "move") {
      await orgQuery(
        c,
        scope,
        "update presence set seat_id = $3, updated_at = now() where org_id = $1 and id = $2",
        [active.id, seatId],
      );
      const { rows: to } = await orgQuery<{ code: string }>(
        c,
        scope,
        "select code from seats where org_id = $1 and id = $2",
        [seatId],
      );
      await writeAudit(c, scope, {
        actorSub: sub,
        action: "presence.move",
        entity: "presence",
        entityId: active.id,
        meta: { room: active.room_code, from: active.seat_code, to: to[0]?.code },
      });
      await notifyRoom(c, scope, active.room_id, "presence");
    }
    return toDto((await loadActive(c, scope, memberId, today))!);
  });
}

/**
 * PRE-10: sets or clears (`null`) the status of the caller's active check-in. Refuses only with 409 `not_checked_in`
 * (no active check-in today, or no member row). Display only (D78): no audit row (amends SYS-03 for statuses).
 */
export function setPresenceStatus(
  db: Db,
  scope: OrgScope,
  sub: string,
  status: MyPresenceDto["status"],
  now: Date = new Date(),
): Promise<Result<MyPresenceDto>> {
  const today = workDateUtc7(now);
  return inTx(db, async (c) => {
    const { rows: me } = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 and sub = $2 for no key update",
      [sub],
    );
    if (!me[0]) throw new Abort(refusal(409, "not_checked_in"));
    const memberId = me[0].id;
    const { rows } = await orgQuery<{ room_id: string }>(
      c,
      scope,
      `update presence t set status_key = $4, updated_at = now()
       where t.org_id = $1 and t.id in (
         select p.id from ${PRESENCE_FROM}
         where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")})
       returning t.room_id`,
      [memberId, today, status],
    );
    if (!rows[0]) throw new Abort(refusal(409, "not_checked_in"));
    await notifyRoom(c, scope, rows[0].room_id, "presence");
    return toDto((await loadActive(c, scope, memberId, today))!);
  });
}

/** The caller's own state: the active check-in (if any) and the latest check-in per room, newest first. */
export async function getMyPresence(
  db: Query,
  scope: OrgScope,
  sub: string,
  now: Date = new Date(),
): Promise<MyPresenceResponse> {
  const workDate = workDateUtc7(now);
  const { rows: me } = await orgQuery<{ id: string }>(
    db,
    scope,
    "select id from members where org_id = $1 and sub = $2",
    [sub],
  );
  if (!me[0]) return { workDate, presence: null, recent: [] };
  const active = await loadActive(db, scope, me[0].id, workDate);
  const { rows } = await orgQuery<{ room_id: string; room_code: string; last: string }>(
    db,
    scope,
    `select t.room_id, t.room_code, t.last from (
       select distinct on (r.id) r.id as room_id, r.code as room_code, p.checked_in_at,
              ${CHECKED_IN_AT} as last
       from ${PRESENCE_FROM}
       where p.org_id = $1 and p.member_id = $2
       order by r.id, p.checked_in_at desc
     ) t order by t.checked_in_at desc limit 100`,
    [me[0].id],
  );
  return {
    workDate,
    presence: active ? toDto(active) : null,
    recent: rows.map((r) => ({
      roomId: r.room_id,
      roomCode: r.room_code,
      lastCheckedInAt: r.last,
    })),
  };
}
