import "server-only";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { requestDecided, seatReleased } from "@/lib/notifications/build";
import { ROOM_DISABLED_NOTE } from "@/lib/requests/types";
import type { DisableImpact, RoomDto } from "@/lib/rooms/types";
import { writeAudit } from "@/server/audit/write";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { endPresenceForRoom } from "@/server/presence/end";
import { activeWhere } from "@/server/presence/sql";
import { stopRoomMusic } from "@/server/music/playback";
import { notifyRoom } from "@/server/realtime/notify";
import { inTx, loadRoom, type Db, type Result } from "./rooms";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

const notFound = { ok: false, status: 404, code: "not_found" } as const;

type ImpactRow = {
  occupied: number;
  members: number;
  devices: number;
  pending: number;
  check_ins: number;
};

async function impactOf(c: Query, scope: OrgScope, id: string): Promise<DisableImpact> {
  const { rows } = await orgQuery<ImpactRow>(
    c,
    scope,
    `select count(s.occupant_id)::int as occupied, count(distinct s.occupant_id)::int as members,
       (select count(*)::int from devices d join seats ds on ds.org_id = d.org_id and ds.id = d.seat_id
         where d.org_id = $1 and ds.room_id = $2) as devices,
       (select count(*)::int from seat_requests q join seats qs on qs.org_id = q.org_id and qs.id = q.seat_id
         where q.org_id = $1 and q.status = 'pending' and qs.room_id = $2) as pending,
       (select count(*)::int from presence p join seats s on s.org_id = p.org_id and s.id = p.seat_id
         where p.org_id = $1 and s.room_id = $2 and ${activeWhere("$3")}) as check_ins
     from seats s where s.org_id = $1 and s.room_id = $2`,
    [id, workDateUtc7(new Date())],
  );
  const r = rows[0]!;
  return {
    occupiedSeats: r.occupied,
    members: r.members,
    placedDevices: r.devices,
    pendingRequests: r.pending,
    activeCheckIns: r.check_ins,
  };
}

/** ROO-03: what disabling would release, for the Admin's confirm dialog. */
export async function getDisableImpact(
  db: Query,
  scope: OrgScope,
  id: string,
): Promise<Result<DisableImpact>> {
  const { rows } = await orgQuery(db, scope, "select id from rooms where org_id = $1 and id = $2", [
    id,
  ]);
  if (!rows[0]) return notFound;
  return { ok: true, value: await impactOf(db, scope, id) };
}

type LockedRoom = { id: string; code: string; disabled_at: string | null };

async function lockRoomRow(c: Query, scope: OrgScope, id: string): Promise<LockedRoom | null> {
  const { rows } = await orgQuery<LockedRoom>(
    c,
    scope,
    "select id, code, disabled_at from rooms where org_id = $1 and id = $2 for update",
    [id],
  );
  return rows[0] ?? null;
}

/**
 * ROO-03 / D96: disables a room in one transaction. Lock order: the acting member row (`for key share`, so it cannot
 * deadlock with deactivateMember's `for update`), the room `for update`, its seats by id, then devices, presence,
 * seats, requests, chat. A second disable returns the room and writes nothing.
 */
export async function disableRoom(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
): Promise<Result<RoomDto>> {
  const r = await finish(
    inTx(db, async (c) => {
      const { rows: actors } = await orgQuery<{ id: string }>(
        c,
        scope,
        "select id from members where org_id = $1 and sub = $2::uuid for key share",
        [actorSub],
      );
      const actorId = actors[0]?.id ?? null;
      const room = await lockRoomRow(c, scope, id);
      if (!room) return null;
      if (room.disabled_at !== null) return loadRoom(c, scope, id);
      const { rows: seats } = await orgQuery<{
        id: string;
        code: string;
        occupant_id: string | null;
      }>(
        c,
        scope,
        "select id, code, occupant_id from seats where org_id = $1 and room_id = $2 order by id for update",
        [id],
      );
      const impact = await impactOf(c, scope, id);
      // Devices go back to the owner's inventory; the owner stays (D96), so the unowned checks are not involved.
      const { rows: devices } = await orgQuery(
        c,
        scope,
        `update devices set role = 'secondary', seat_id = null, updated_at = now()
         where org_id = $1 and seat_id in (select id from seats where org_id = $1 and room_id = $2) returning id`,
        [id],
      );
      await endPresenceForRoom(c, scope, actorSub, id, "room_disabled");
      const released = seats.filter((s) => s.occupant_id !== null);
      if (released.length > 0) {
        await orgQuery(
          c,
          scope,
          `update seats set occupant_id = null, updated_at = now()
           where org_id = $1 and room_id = $2 and occupant_id is not null`,
          [id],
        );
      }
      for (const s of released) {
        await writeAudit(c, scope, {
          actorSub,
          action: "seat.unassign",
          entity: "seat",
          entityId: s.id,
          meta: {
            code: s.code,
            memberId: null,
            previousOccupantId: s.occupant_id,
            reason: "room_disabled",
          },
        });
      }
      const { rows: rejected } = await orgQuery<{ id: string; subject_id: string; code: string }>(
        c,
        scope,
        `update seat_requests q set status = 'rejected', note = $3, decided_by_id = $4::uuid,
           decided_at = now(), updated_at = now()
         from seats s
         where q.org_id = $1 and s.org_id = q.org_id and s.id = q.seat_id and s.room_id = $2
           and q.status = 'pending'
         returning q.id, q.subject_id, s.code`,
        [id, ROOM_DISABLED_NOTE, actorId],
      );
      for (const r of rejected) {
        await writeAudit(c, scope, {
          actorSub,
          action: "request.reject",
          entity: "seat_request",
          entityId: r.id,
          meta: { seat: r.code, auto: true, reason: "room_disabled" },
        });
      }
      await orgQuery(c, scope, "delete from chat_read where org_id = $1 and room_id = $2", [id]);
      const { rows: chat } = await orgQuery<{ n: number }>(
        c,
        scope,
        `with d as (delete from chat_message where org_id = $1 and room_id = $2 returning id)
         select count(*)::int as n from d`,
        [id],
      );
      await orgQuery(
        c,
        scope,
        `update rooms set disabled_at = now(), disabled_by = $3, updated_at = now()
         where org_id = $1 and id = $2`,
        [id, actorSub],
      );
      await writeAudit(c, scope, {
        actorSub,
        action: "room.disable",
        entity: "room",
        entityId: id,
        meta: {
          code: room.code,
          pairs: released.map((s) => ({ seat: s.code, memberId: s.occupant_id })),
          devices: devices.length,
          requests: rejected.length,
          checkIns: impact.activeCheckIns,
          chatMessages: chat[0]?.n ?? 0,
        },
      });
      // NTF-01: notifications last; the insert drops the acting Admin's own seat and request.
      await writeNotifications(c, scope, actorSub, [
        ...released.map((s) =>
          seatReleased(s.occupant_id!, s.id, { seat: s.code, room: room.code }, "room_disabled"),
        ),
        ...rejected.map((r) =>
          requestDecided(
            r.subject_id,
            r.id,
            "rejected",
            { seat: r.code, room: room.code },
            "room_disabled",
          ),
        ),
      ]);
      await notifyRoom(c, scope, id, "presence");
      await notifyRoom(c, scope, id, "chat");
      return loadRoom(c, scope, id);
    }),
  );
  // The room's music stops after the commit (ROO-03, D173); a repeat finds it stopped and signals nothing.
  if (r.ok) await stopRoomMusic(scope.orgId, id);
  return r;
}

/** ROO-03: re-enables a room. Seats come back empty; nothing is restored. Enabling an enabled room writes nothing. */
export function enableRoom(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
): Promise<Result<RoomDto>> {
  return finish(
    inTx(db, async (c) => {
      const room = await lockRoomRow(c, scope, id);
      if (!room) return null;
      if (room.disabled_at === null) return loadRoom(c, scope, id);
      await orgQuery(
        c,
        scope,
        `update rooms set disabled_at = null, disabled_by = null, updated_at = now()
         where org_id = $1 and id = $2`,
        [id],
      );
      await writeAudit(c, scope, {
        actorSub,
        action: "room.enable",
        entity: "room",
        entityId: id,
        meta: { code: room.code },
      });
      await notifyRoom(c, scope, id, "presence");
      return loadRoom(c, scope, id);
    }),
  );
}

/** A missing room (null from the transaction) answers 404; nothing was written in that case. */
async function finish(p: Promise<Result<RoomDto | null>>): Promise<Result<RoomDto>> {
  const r = await p;
  if (!r.ok) return r;
  return r.value ? { ok: true, value: r.value } : notFound;
}
