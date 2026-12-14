import "server-only";
import type { ExistingSeat } from "@/lib/layout-ai/types";
import { savedLayoutMinimum } from "@/lib/layout-editor/resize";
import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readLayoutRows } from "@/server/layout/layout";
import { listMapItems } from "@/server/map-items/map-items";
import { listSeatSets } from "@/server/seat-sets/seat-sets";

export type AiRoomContext = {
  room: { id: string; code: string; w: number; h: number; saved: boolean; layoutVersion: number };
  layout: RoomLayout;
  seatShapes: Record<string, SeatShapeRef>;
  seats: ExistingSeat[];
  /** D113: any seat of the room has an occupant. */
  occupied: boolean;
  items: MapItemDto[];
  seatSets: SeatSetDto[];
  /** The smallest grid that holds the saved layout; 1 x 1 for an unsaved room. */
  min: { w: number; h: number };
};

type SeatFacts = {
  id: string;
  code: string;
  seq: number;
  occupied: boolean;
  has_device: boolean;
  has_pending: boolean;
};

/** The room, its seats and the catalog in one short read transaction; nothing is held afterwards. Null when the room is not in the org. */
export async function loadAiRoomContext(
  pool: TxPool,
  scope: OrgScope,
  sub: string,
  roomId: string,
): Promise<AiRoomContext | null> {
  return withTx(pool, async (c) => {
    const read = await readLayoutRows(c, scope, sub, roomId, "admin");
    if (!read) return null;
    const { rows } = await orgQuery<SeatFacts>(
      c,
      scope,
      `select s.id, s.code, s.seq, s.occupant_id is not null as occupied,
              exists(select 1 from devices d where d.org_id = s.org_id and d.seat_id = s.id) as has_device,
              exists(select 1 from seat_requests r where r.org_id = s.org_id and r.seat_id = s.id
                       and r.status = 'pending') as has_pending
         from seats s where s.org_id = $1 and s.room_id = $2
         order by s.seq, s.id limit ${LAYOUT_LIMITS.seats + 1}`,
      [roomId],
    );
    const items = (await listMapItems(c, scope, { includeHidden: true })).value.items;
    const seatSets = (await listSeatSets(c, scope)).value.sets;
    const seats: ExistingSeat[] = rows.slice(0, LAYOUT_LIMITS.seats).flatMap((s) => {
      const set = read.seatShapes[s.id];
      return set
        ? [
            {
              id: s.id,
              code: s.code,
              seq: s.seq,
              set,
              hasDevice: s.has_device,
              hasPendingRequest: s.has_pending,
            },
          ]
        : [];
    });
    const min = savedLayoutMinimum(read, catalogSpecs(items, registrySpecs));
    return {
      room: {
        id: read.room.id,
        code: read.room.code,
        w: read.layout.w,
        h: read.layout.h,
        saved: read.saved,
        layoutVersion: read.version,
      },
      layout: read.layout,
      seatShapes: read.seatShapes,
      seats,
      occupied: rows.some((s) => s.occupied),
      items,
      seatSets,
      min,
    };
  });
}

/** The catalog without any room (LAY-08 phase 3: the room does not exist yet) in one short read transaction. */
export async function loadAiCatalogContext(
  pool: TxPool,
  scope: OrgScope,
): Promise<{ items: MapItemDto[]; seatSets: SeatSetDto[] }> {
  return withTx(pool, async (c) => ({
    items: (await listMapItems(c, scope, { includeHidden: true })).value.items,
    seatSets: (await listSeatSets(c, scope)).value.sets,
  }));
}
