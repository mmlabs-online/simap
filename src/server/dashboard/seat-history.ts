import "server-only";
import {
  SEAT_HISTORY_ACTIONS,
  buildSeatHistory,
  type SeatHistoryDto,
  type SeatHistoryEvent,
  type SeatHistoryScope,
} from "@/lib/dashboard/seat-history";
import type { SeatHistoryQuery } from "@/lib/validate/seat-history-query";
import { withTx, type TxPool } from "@/server/db/tx";
import { txTimeout } from "@/server/devices/pg-error";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

export const SEAT_HISTORY_TX_LIMITS = { statementTimeoutMs: 5_000 } as const;

export type SeatHistoryResult =
  | { ok: true; value: SeatHistoryDto }
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 503; code: "unavailable" };

type EventRow = {
  id: string;
  action: string;
  entity_id: string | null;
  at_us: string;
  code: string | null;
  room_id: string | null;
  room: string | null;
  member_id: string | null;
  from: string | null;
  to: string | null;
  released: boolean | null;
};

const ROOM_SQL = "select id, code, name from rooms where org_id = $1 and id = $2";

const FIRST_SQL = `select (extract(epoch from min(created_at)) * 1000000)::bigint::text as first_us
  from audit_log where org_id = $1`;

/** No whole `meta`, no actor; UTC+7 days are cut in TS from the microsecond epoch (no time-zone SQL). */
export const SEAT_HISTORY_EVENTS_SQL = `select id, action, entity_id,
    (extract(epoch from created_at) * 1000000)::bigint::text as at_us,
    meta->>'code' as code, meta->>'roomId' as room_id, meta->>'room' as room,
    meta->>'memberId' as member_id, meta->>'from' as "from", meta->>'to' as "to",
    (meta->>'released') = 'true' as released
  from audit_log
  where org_id = $1 and entity = any($2::text[]) and action = any($3::text[])`;

const SEATS_SQL = "select id, room_id from seats where org_id = $1";
const ROOMS_SQL = "select id, code from rooms where org_id = $1";

/** DSH-03: the seat-usage series rebuilt from the audit log in one read-only snapshot. Reads no presence (D78). */
export async function getSeatHistory(
  pool: TxPool,
  scope: OrgScope,
  q: SeatHistoryQuery,
  now: Date = new Date(),
): Promise<SeatHistoryResult> {
  try {
    return await withTx(pool, async (c): Promise<SeatHistoryResult> => {
      await c.query("set transaction isolation level repeatable read, read only");
      await c.query("select set_config('statement_timeout', $1, true)", [
        String(SEAT_HISTORY_TX_LIMITS.statementTimeoutMs),
      ]);
      let hs: SeatHistoryScope = { kind: "org" };
      if (q.roomId !== undefined) {
        const { rows } = await orgQuery<{ id: string; code: string; name: string }>(
          c,
          scope,
          ROOM_SQL,
          [q.roomId],
        );
        const r = rows[0];
        if (!r) return { ok: false, status: 404, code: "not_found" };
        hs = { kind: "room", roomId: r.id, roomCode: r.code, roomName: r.name };
      }
      const first = (await orgQuery<{ first_us: string | null }>(c, scope, FIRST_SQL)).rows[0];
      const { rows } = await orgQuery<EventRow>(c, scope, SEAT_HISTORY_EVENTS_SQL, [
        ["seat", "room", "member"],
        [...SEAT_HISTORY_ACTIONS],
      ]);
      const seatRows = (await orgQuery<{ id: string; room_id: string }>(c, scope, SEATS_SQL)).rows;
      const roomRows = (await orgQuery<{ id: string; code: string }>(c, scope, ROOMS_SQL)).rows;
      const events: SeatHistoryEvent[] = rows.map((r) => ({
        id: r.id,
        action: r.action,
        entityId: r.entity_id,
        atUs: Number(r.at_us),
        code: r.code,
        roomId: r.room_id,
        room: r.room,
        memberId: r.member_id,
        from: r.from,
        to: r.to,
        released: r.released === true,
      }));
      const value = buildSeatHistory(events, {
        nowMs: now.getTime(),
        range: q.range,
        scope: hs,
        firstAuditAtUs: first?.first_us ? Number(first.first_us) : null,
        hints: { seatRoom: new Map(seatRows.map((s) => [s.id, s.room_id])), rooms: roomRows },
      });
      return { ok: true, value };
    });
  } catch (err) {
    if (txTimeout(err) === "statement") return { ok: false, status: 503, code: "unavailable" };
    throw err;
  }
}
