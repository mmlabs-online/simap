import "server-only";
import { buildRoomSignal, ROOM_EVENTS_CHANNEL, type RoomSignalKind } from "@/lib/realtime/signal";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * D93: sends one room signal with `pg_notify` inside the caller's transaction, so Postgres delivers it on commit and
 * drops it on rollback. The org comes from the verified scope (R6); the payload carries ids and the kind only.
 */
export async function notifyRoom(
  c: Query,
  scope: OrgScope,
  roomId: string,
  kind: RoomSignalKind,
): Promise<void> {
  await orgQuery(
    c,
    scope,
    "select pg_notify($2, $3) from (select $1::uuid as org_id) o where o.org_id = $1::uuid",
    [ROOM_EVENTS_CHANNEL, buildRoomSignal(scope.orgId, roomId, kind)],
  );
}

/** `notifyRoom` for many rooms of the org, in one statement. */
export async function notifyRooms(
  c: Query,
  scope: OrgScope,
  roomIds: readonly string[],
  kind: RoomSignalKind,
): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select pg_notify($2, p.payload) from (select $1::uuid as org_id) o, unnest($3::text[]) as p(payload)
     where o.org_id = $1::uuid`,
    [ROOM_EVENTS_CHANNEL, roomIds.map((id) => buildRoomSignal(scope.orgId, id, kind))],
  );
}
