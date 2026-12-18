import "server-only";
import type { RoomPresenceResponse } from "@/lib/presence/types";
import { characterOfStored, petOfStored } from "@/lib/character-look/resolve";
import { toStatus } from "@/lib/presence/status";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { Tier } from "@/lib/auth/tier";
import { readLookOptions } from "@/server/character-options/look-options";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { findVisibleRoom } from "@/server/rooms/visibility";
import { activeWhere, CHECKED_IN_AT, PRESENCE_FROM } from "./sql";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type RoomPresenceResult =
  | { ok: true; value: RoomPresenceResponse }
  | { ok: false; status: 404; code: "not_found" };

type LookOpts = Parameters<typeof characterOfStored>[1];

/** The look of a seatless row: its character, and its pet when it wears a resolvable one (SIM-248). */
function lobbyLook(r: { pixel_look_v2: unknown; member_id: string }, lookOpts: LookOpts) {
  const pet = petOfStored(r.pixel_look_v2, lookOpts);
  return {
    character: characterOfStored({ v2: r.pixel_look_v2, v1: null, seed: r.member_id }, lookOpts),
    ...(pet ? { pet } : {}),
  };
}

/** PRE-06: who is checked in to the room now, for any member of the org. No ended rows, no email or sub. */
export async function listRoomPresence(
  db: Db,
  scope: OrgScope,
  tier: Tier,
  roomId: string,
  now: Date = new Date(),
): Promise<RoomPresenceResult> {
  if (!(await findVisibleRoom(db, scope, tier, roomId)))
    return { ok: false, status: 404, code: "not_found" };
  const today = workDateUtc7(now);
  const { rows } = await orgQuery(
    db,
    scope,
    `select m.id as member_id, m.display_name, p.seat_id, s.code as seat_code,
            ${CHECKED_IN_AT} as checked_in_at, p.source, p.status_key,
            m.pixel_look_v2, (m.photo_drive_file_id is not null) as has_photo, m.photo_version
     from ${PRESENCE_FROM}
       join members m on m.org_id = p.org_id and m.id = p.member_id
     where p.org_id = $1 and p.room_id = $2 and ${activeWhere("$3")} and m.status = 'active'
     order by p.checked_in_at, s.code nulls last`,
    [roomId, today],
  );
  // PRE-16: a seatless row is drawn as a character, so it carries its look (one options read, only when needed).
  const lookOpts = rows.some((r) => r.seat_id === null) ? await readLookOptions(db, scope) : null;
  return {
    ok: true,
    value: {
      roomId,
      workDate: today,
      members: rows.map((r) => ({
        memberId: r.member_id,
        displayName: r.display_name,
        seatId: r.seat_id,
        seatCode: r.seat_code,
        checkedInAt: r.checked_in_at,
        source: r.source,
        status: toStatus(r.status_key),
        hasPhoto: r.has_photo,
        photoVersion: r.photo_version,
        ...(r.seat_id === null && lookOpts ? lobbyLook(r, lookOpts) : {}),
      })),
    },
  };
}
