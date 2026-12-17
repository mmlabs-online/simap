import "server-only";
import { ISO } from "@/server/requests/requests";

/**
 * Presence joined to its room (from `presence.room_id`) and, when it has one, its seat; every join repeats org_id (R6).
 * Provides the aliases `p`, `r` and `s` that `activeWhere` and `ACTIVE_COLUMNS` need. `s` is null for a lobby row.
 */
export const PRESENCE_FROM = `presence p
  join rooms r on r.org_id = p.org_id and r.id = p.room_id
  left join seats s on s.org_id = p.org_id and s.id = p.seat_id`;

/**
 * The one "active" rule (PRE-03, PRE-05, PRE-16, D82): today's open row whose seat is still held by the member, or a
 * seatless row in a lobby. Needs the `p`, `r`, `s` aliases of `PRESENCE_FROM`.
 */
export const activeWhere = (todayParam: string) =>
  `(p.work_date = ${todayParam}::date and p.checked_out_at is null
    and ((p.seat_id is null and r.lobby) or s.occupant_id = p.member_id))`;

export const CHECKED_IN_AT = `to_char(p.checked_in_at at time zone 'UTC', ${ISO})`;

export const ACTIVE_COLUMNS = `p.id, p.seat_id, p.room_id, s.code as seat_code, r.code as room_code,
  ${CHECKED_IN_AT} as checked_in_at, p.source, p.status_key`;
