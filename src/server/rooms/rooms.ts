import "server-only";
import { canDeleteDirectly } from "@/lib/rooms/delete-impact";
import { nextSeatSeq, renameSeatCodes } from "@/lib/rooms/seat-code";
import { requestDecided, seatReleased } from "@/lib/notifications/build";
import type { Tier } from "@/lib/auth/tier";
import type { DeleteImpact, RoomDto } from "@/lib/rooms/types";
import type { RoomCreateValue, RoomPatchValue } from "@/lib/validate/room";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { dropJukebox, setLoungeMark } from "@/server/music/playback";
import { writeNotifications } from "@/server/notifications/write";
import { endPresenceForRoom } from "@/server/presence/end";
import { roomConflict } from "./pg-error";
import { COUNTED_ROOM_SQL, visibleRoomSql } from "./visibility";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type Db = TxPool & Query;

export type Refusal = {
  ok: false;
  status: 404 | 409;
  code: "not_found" | "room_code_taken" | "room_not_empty" | "room_has_seats";
};
export type Result<T> = { ok: true; value: T } | Refusal;

const notFound: Refusal = { ok: false, status: 404, code: "not_found" };

/** Thrown inside a transaction to roll it back and answer with a domain refusal. */
class Abort extends Error {
  constructor(readonly refusal: Refusal) {
    super("abort");
  }
}

export async function inTx<T>(pool: Db, fn: (c: TxClient) => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await withTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    if (roomConflict(err)) return { ok: false, status: 409, code: "room_code_taken" };
    throw err;
  }
}

type RoomRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  floor: string | null;
  seat_count: number;
  occupied_count: number;
  disabled: boolean;
  music_lounge: boolean;
  lobby: boolean;
};

const toDto = (r: RoomRow): RoomDto => ({
  id: r.id,
  code: r.code,
  name: r.name,
  description: r.description,
  floor: r.floor,
  seatCount: r.seat_count,
  occupiedCount: r.occupied_count,
  disabled: r.disabled,
  musicLounge: r.music_lounge,
  lobby: r.lobby,
});

const ROOM_SELECT = `select r.id, r.code, r.name, r.description, r.floor, r.disabled_at is not null as disabled, r.music_lounge, r.lobby,
    count(s.id)::int as seat_count, count(s.occupant_id)::int as occupied_count
  from rooms r left join seats s on s.org_id = r.org_id and s.room_id = r.id
  where r.org_id = $1`;

/** `view`: the caller's tier (a User never gets a disabled room), or "counted" for the Dashboard (enabled rooms only). */
export async function listRooms(
  db: Query,
  scope: OrgScope,
  view: Tier | "counted",
): Promise<RoomDto[]> {
  const filter = view === "counted" ? COUNTED_ROOM_SQL("r") : visibleRoomSql("r", view);
  const { rows } = await orgQuery<RoomRow>(
    db,
    scope,
    `${ROOM_SELECT} and ${filter} group by r.id order by r.code limit 500`,
  );
  return rows.map(toDto);
}

export async function loadRoom(db: Query, scope: OrgScope, id: string): Promise<RoomDto> {
  const { rows } = await orgQuery<RoomRow>(
    db,
    scope,
    `${ROOM_SELECT} and r.id = $2 group by r.id`,
    [id],
  );
  return toDto(rows[0]!);
}

/**
 * The room insert and its `room.create` audit row inside the caller's transaction. `extra` (LAY-08 phase 3, SIM-119.7b)
 * sets the id, the grid size and extra audit meta; without it the room is a plain ROO-01 room.
 */
export async function insertRoomTx(
  c: TxClient,
  scope: OrgScope,
  actorSub: string,
  v: RoomCreateValue,
  extra?: { id: string; w: number; h: number; meta: Record<string, unknown> },
): Promise<string> {
  // The select-from-subselect form satisfies orgQuery's org_id = $1 guard; org_id is always the scope org.
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    `insert into rooms (id, org_id, code, name, description, floor, grid_w, grid_h, layout_version)
     select coalesce($6::uuid, gen_random_uuid()), o.org_id, $2::text, $3::text, $4::text, $5::text,
            $7::int, $8::int, case when $7::int is null then 0 else 1 end
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid returning id`,
    [v.code, v.name, v.description, v.floor, extra?.id ?? null, extra?.w ?? null, extra?.h ?? null],
  );
  const id = rows[0]!.id;
  await writeAudit(c, scope, {
    actorSub,
    action: "room.create",
    entity: "room",
    entityId: id,
    meta: { code: v.code, ...extra?.meta },
  });
  return id;
}

export function createRoom(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  v: RoomCreateValue,
): Promise<Result<RoomDto>> {
  return inTx(db, async (c) => loadRoom(c, scope, await insertRoomTx(c, scope, actorSub, v)));
}

async function lockRoom(
  c: Query,
  scope: OrgScope,
  id: string,
): Promise<{ id: string; code: string; music_lounge: boolean; lobby: boolean }> {
  const { rows } = await orgQuery<{
    id: string;
    code: string;
    music_lounge: boolean;
    lobby: boolean;
  }>(
    c,
    scope,
    "select id, code, music_lounge, lobby from rooms where org_id = $1 and id = $2 for update",
    [id],
  );
  if (!rows[0]) throw new Abort(notFound);
  return rows[0];
}

const COLUMNS = ["code", "name", "description", "floor"] as const;

export async function updateRoom(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  patch: RoomPatchValue,
): Promise<Result<RoomDto>> {
  let markTo: boolean | undefined;
  const r = await inTx(db, async (c) => {
    const current = await lockRoom(c, scope, id);
    const fields = COLUMNS.filter((k) => patch[k] !== undefined);
    const flagChanged =
      patch.musicLounge !== undefined && patch.musicLounge !== current.music_lounge;
    const lobbyChanged = patch.lobby !== undefined && patch.lobby !== current.lobby;
    if (lobbyChanged) {
      if (patch.lobby) {
        const { rows: has } = await orgQuery<{ found: boolean }>(
          c,
          scope,
          "select exists(select 1 from seats where org_id = $1 and room_id = $2) as found",
          [id],
        );
        if (has[0]!.found) throw new Abort({ ok: false, status: 409, code: "room_has_seats" });
      } else {
        await endPresenceForRoom(c, scope, actorSub, id, "lobby_unmarked");
      }
    }
    const sets = fields.map((k, i) => `${k} = $${i + 3}`);
    const values: unknown[] = fields.map((k) => patch[k]);
    if (flagChanged) {
      sets.push(`music_lounge = $${values.length + 3}`);
      values.push(patch.musicLounge);
    }
    if (lobbyChanged) {
      sets.push(`lobby = $${values.length + 3}`);
      values.push(patch.lobby);
    }
    if (sets.length > 0) {
      await orgQuery(
        c,
        scope,
        `update rooms set ${sets.join(", ")}, updated_at = now() where org_id = $1 and id = $2`,
        [id, ...values],
      );
    }
    const meta: Record<string, unknown> = { fields };
    if (patch.code !== undefined && patch.code !== current.code) {
      const { rows: seats } = await orgQuery<{ id: string; seq: number }>(
        c,
        scope,
        "select id, seq from seats where org_id = $1 and room_id = $2",
        [id],
      );
      const renamed = renameSeatCodes(patch.code, seats);
      if (renamed.length > 0) {
        await orgQuery(
          c,
          scope,
          `update seats set code = v.code, updated_at = now()
           from unnest($2::uuid[], $3::text[]) as v(id, code)
           where seats.org_id = $1 and seats.id = v.id`,
          [renamed.map((s) => s.id), renamed.map((s) => s.code)],
        );
      }
      Object.assign(meta, { from: current.code, to: patch.code, seats: renamed.length });
    }
    if (fields.length > 0) {
      await writeAudit(c, scope, {
        actorSub,
        action: "room.update",
        entity: "room",
        entityId: id,
        meta,
      });
    }
    if (flagChanged) {
      await writeAudit(c, scope, {
        actorSub,
        action: "room.music_lounge",
        entity: "room",
        entityId: id,
        meta: { from: current.music_lounge, to: patch.musicLounge },
      });
      markTo = patch.musicLounge;
    }
    if (lobbyChanged) {
      await writeAudit(c, scope, {
        actorSub,
        action: "room.lobby",
        entity: "room",
        entityId: id,
        meta: { from: current.lobby, to: patch.lobby },
      });
    }
    return loadRoom(c, scope, id);
  });
  // Memory follows the committed flag, never a rolled-back one (PRE-15).
  if (r.ok && markTo !== undefined) await setLoungeMark(db, scope, id, markTo);
  return r;
}

type ImpactRow = { seats: number; occupied: number; devices: number; pending: number };

async function impactOf(c: Query, scope: OrgScope, id: string): Promise<DeleteImpact> {
  const { rows } = await orgQuery<ImpactRow>(
    c,
    scope,
    `select count(*)::int as seats, count(s.occupant_id)::int as occupied,
       (select count(*)::int from devices d join seats ds on ds.org_id = d.org_id and ds.id = d.seat_id
         where d.org_id = $1 and ds.room_id = $2) as devices,
       (select count(*)::int from seat_requests q join seats qs on qs.org_id = q.org_id and qs.id = q.seat_id
         where q.org_id = $1 and q.status = 'pending' and qs.room_id = $2) as pending
     from seats s where s.org_id = $1 and s.room_id = $2`,
    [id],
  );
  const r = rows[0]!;
  return {
    seats: r.seats,
    occupiedSeats: r.occupied,
    placedDevices: r.devices,
    pendingRequests: r.pending,
  };
}

export async function getDeleteImpact(
  db: Query,
  scope: OrgScope,
  id: string,
): Promise<Result<DeleteImpact>> {
  const { rows } = await orgQuery(db, scope, "select id from rooms where org_id = $1 and id = $2", [
    id,
  ]);
  if (!rows[0]) return notFound;
  return { ok: true, value: await impactOf(db, scope, id) };
}

/**
 * Seat/device lock order (every writer of seats, occupants, device placement, seat-request approval):
 * 0. a member row `for update` before any room/seat lock (deactivating a member, SIM-011), or `for share`
 *    for the target member when assigning an occupant (SIM-012);
 * 1. room row first: `for update` when creating, deleting or renaming seats (lockRoom, allocateSeatSeq),
 *    `for share` when only changing an existing seat's occupant or placing/moving a device on it;
 * 2. then seat rows `for update`, in ascending id order when more than one;
 * 3. then devices / seat_requests.
 * Chat writers (SIM-081): own member row `for no key update` -> room `for share` -> per-room advisory xact lock ->
 * chat rows.
 * Chat mute votes (SIM-309): the caller's and the target's member rows `for no key update` in one statement, by id ->
 * room `for share` -> vote rows -> mute row. No per-room chat lock. The member sync locks members in no order, so both
 * vote transactions run again on a deadlock (`withBattleTx`).
 * Ending a mute (SIM-309.2): the target's member row -> mute row.
 * Notifications are written last (no FK, no lock) via `writeNotifications`; every new seat-changing path must call it
 * (NTF-01).
 * Never take a seat lock before the room row, never lock a room while holding a seat lock.
 * deleteRoom holds the room then all its seats, so a concurrent writer either committed before
 * (and is counted by the impact check) or waits and then fails the row check.
 */
export async function deleteRoom(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  force: boolean,
): Promise<Result<null>> {
  const r = await inTx(db, async (c) => {
    const room = await lockRoom(c, scope, id);
    const { rows: seats } = await orgQuery<{ id: string; code: string }>(
      c,
      scope,
      "select id, code from seats where org_id = $1 and room_id = $2 order by id for update",
      [id],
    );
    const impact = await impactOf(c, scope, id);
    if (!force && !canDeleteDirectly(impact)) {
      throw new Abort({ ok: false, status: 409, code: "room_not_empty" });
    }
    // NTF-01: read before the writes; `delete from seats` cascades the pending requests away.
    const { rows: occupied } = await orgQuery<{ id: string; code: string; occupant_id: string }>(
      c,
      scope,
      "select id, code, occupant_id from seats where org_id = $1 and room_id = $2 and occupant_id is not null",
      [id],
    );
    const { rows: dropped } = await orgQuery<{ id: string; subject_id: string; code: string }>(
      c,
      scope,
      `select q.id, q.subject_id, s.code from seat_requests q
       join seats s on s.org_id = q.org_id and s.id = q.seat_id
       where q.org_id = $1 and s.room_id = $2 and q.status = 'pending'
       for update of q`,
      [id],
    );
    await orgQuery(
      c,
      scope,
      `update devices set role = 'secondary', seat_id = null, updated_at = now()
       where org_id = $1 and seat_id in (select id from seats where org_id = $1 and room_id = $2)`,
      [id],
    );
    await endPresenceForRoom(c, scope, actorSub, id, "room_deleted");
    await orgQuery(c, scope, "delete from seats where org_id = $1 and room_id = $2", [id]);
    await orgQuery(c, scope, "delete from rooms where org_id = $1 and id = $2", [id]);
    await writeAudit(c, scope, {
      actorSub,
      action: "room.delete",
      entity: "room",
      entityId: id,
      meta: {
        code: room.code,
        seats: impact.seats,
        devices: impact.placedDevices,
        pending: impact.pendingRequests,
        forced: force,
      },
    });
    // D124: per-seat rows so the DSH-03 history stays exact; ids stay in the log after the delete.
    for (const s of occupied) {
      await writeAudit(c, scope, {
        actorSub,
        action: "seat.release",
        entity: "seat",
        entityId: s.id,
        meta: {
          code: s.code,
          room: room.code,
          roomId: id,
          previousOccupantId: s.occupant_id,
          reason: "room_deleted",
        },
      });
    }
    for (const s of seats) {
      await writeAudit(c, scope, {
        actorSub,
        action: "seat.delete",
        entity: "seat",
        entityId: s.id,
        meta: { code: s.code, room: room.code, roomId: id, reason: "room_deleted" },
      });
    }
    await writeNotifications(c, scope, actorSub, [
      ...occupied.map((s) =>
        seatReleased(s.occupant_id, s.id, { seat: s.code, room: room.code }, "room_deleted"),
      ),
      ...dropped.map((r) =>
        requestDecided(
          r.subject_id,
          r.id,
          "rejected",
          { seat: r.code, room: room.code },
          "room_deleted",
        ),
      ),
    ]);
    return null;
  });
  // The playlist went with the room (cascade); its playback state goes after the commit (PRE-14).
  if (r.ok) await dropJukebox(db, scope, id);
  return r;
}

/** D30 mechanism for SIM-015.x: call inside the seat-creation transaction. Same row lock as a rename. */
export async function allocateSeatSeq(
  c: Query,
  scope: OrgScope,
  roomId: string,
): Promise<{ seq: number; roomCode: string } | null> {
  const { rows } = await orgQuery<{ seat_counter: number; code: string }>(
    c,
    scope,
    `update rooms set seat_counter = seat_counter + 1, updated_at = now()
     where org_id = $1 and id = $2 returning seat_counter, code`,
    [roomId],
  );
  const r = rows[0];
  // the row now holds the issued number; nextSeatSeq(previous counter) names the rule
  return r ? { seq: nextSeatSeq(r.seat_counter - 1), roomCode: r.code } : null;
}
