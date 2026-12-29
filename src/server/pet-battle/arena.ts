import "server-only";
import { ARENA_KEY } from "@/lib/sprites/arena";
import type { Kiosk } from "@/server/lottery/kiosk";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** An arena's footprint; the same shape as the kiosk, so `checkKioskReach` measures it. */
export type Arena = Kiosk;

/** An item with one of `spriteKeys` placed in this room of the org, with the room's code, name and state; null if none. */
export async function findRoomFixture(
  db: Db,
  scope: OrgScope,
  roomId: string,
  spriteKeys: readonly string[],
): Promise<Kiosk | null> {
  const { rows } = await orgQuery<{
    room_id: string;
    code: string;
    name: string;
    tile_x: number;
    tile_y: number;
    w: number;
    h: number;
    disabled: boolean;
  }>(
    db,
    scope,
    `select r.id as room_id, r.code, r.name, f.tile_x, f.tile_y, m.w, m.h,
            r.disabled_at is not null as disabled
     from layout_fixtures f
     join rooms r on r.org_id = f.org_id and r.id = f.room_id
     join map_items m on m.org_id = f.org_id and m.builtin_key = f.sprite_key
     where f.org_id = $1 and f.sprite_key = any($2::text[]) and f.room_id = $3
     limit 1`,
    [spriteKeys, roomId],
  );
  const r = rows[0];
  return r
    ? {
        roomId: r.room_id,
        roomCode: r.code,
        roomName: r.name,
        tileX: r.tile_x,
        tileY: r.tile_y,
        w: r.w,
        h: r.h,
        roomDisabled: r.disabled,
      }
    : null;
}

/** The pet arena placed in this room of the org, or null. */
export async function findArena(db: Db, scope: OrgScope, roomId: string): Promise<Arena | null> {
  return findRoomFixture(db, scope, roomId, [ARENA_KEY]);
}
