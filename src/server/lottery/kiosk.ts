import "server-only";
import { LOTTERY_KIOSK_KEY } from "@/lib/lottery/types";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type Kiosk = {
  roomId: string;
  roomCode: string;
  roomName: string;
  tileX: number;
  tileY: number;
  w: number;
  h: number;
  roomDisabled: boolean;
};

/** The org's placed SiLoteri kiosk (at most one, OQ-270), or null. */
export async function findKiosk(db: Db, scope: OrgScope): Promise<Kiosk | null> {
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
     where f.org_id = $1 and f.sprite_key = $2
     limit 1`,
    [LOTTERY_KIOSK_KEY],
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
