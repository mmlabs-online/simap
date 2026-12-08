import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { Emote, EmoteDto, RoomEmotesResponse } from "@/lib/realtime/emotes";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { activeWhere, PRESENCE_FROM } from "@/server/presence/sql";
import { signalRoomLocal } from "@/server/realtime";
import { getEmotes, type Emotes } from "@/server/realtime/emotes";
import { visibleRoomSql } from "@/server/rooms/visibility";
import type { TxPool } from "@/server/db/tx";

type Db = TxPool & { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type EmoteRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "not_checked_in" }
  | { ok: false; status: 422; code: "not_checked_in_here" };

export type SendEmoteResult = { ok: true; value: EmoteDto } | EmoteRefusal;
export type ListEmotesResult =
  | { ok: true; value: RoomEmotesResponse }
  | { ok: false; status: 404; code: "not_found" };

async function roomVisible(db: Db, scope: OrgScope, tier: Tier, roomId: string) {
  const { rows } = await orgQuery(
    db,
    scope,
    `select 1 from rooms r where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", tier)}`,
    [roomId],
  );
  return rows.length > 0;
}

/**
 * PRE-11: the member's own emote. Checks, in order: room visible in the token's org (404), not super_admin (409), an
 * active member row (409), an active check-in today (409), in this room (422). Then the emote goes to server memory
 * and the room is signalled. No database write, no audit row, nothing logged.
 */
export async function sendEmote(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  emote: Emote,
  now: Date,
  deps: Emotes = getEmotes(),
): Promise<SendEmoteResult> {
  if (!(await roomVisible(db, scope, tier, roomId))) {
    return { ok: false, status: 404, code: "not_found" };
  }
  if (access === "super_admin") return { ok: false, status: 409, code: "not_checked_in" };

  const { rows: me } = await orgQuery<{ id: string }>(
    db,
    scope,
    "select id from members where org_id = $1 and sub = $2 and status = 'active'",
    [sub],
  );
  const memberId = me[0]?.id;
  if (!memberId) return { ok: false, status: 409, code: "not_checked_in" };
  const { rows: act } = await orgQuery<{ room_id: string }>(
    db,
    scope,
    `select s.room_id
     from ${PRESENCE_FROM}
     where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")}
     order by p.checked_in_at desc limit 1`,
    [memberId, workDateUtc7(now)],
  );
  const a = act[0];
  if (!a) return { ok: false, status: 409, code: "not_checked_in" };
  if (a.room_id !== roomId) return { ok: false, status: 422, code: "not_checked_in_here" };

  const value = deps.store.set(scope.orgId, roomId, memberId, emote);
  signalRoomLocal(scope.orgId, roomId, "emotes");
  return { ok: true, value };
}

/** PRE-11: the room's live emotes for any org member who can see the room. */
export async function listRoomEmotes(
  db: Db,
  scope: OrgScope,
  tier: Tier,
  roomId: string,
  deps: Emotes = getEmotes(),
): Promise<ListEmotesResult> {
  if (!(await roomVisible(db, scope, tier, roomId))) {
    return { ok: false, status: 404, code: "not_found" };
  }
  return { ok: true, value: { roomId, emotes: deps.store.list(scope.orgId, roomId) } };
}
