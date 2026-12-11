import "server-only";
import { resizeFloors, savedLayoutMinimum } from "@/lib/layout-editor/resize";
import type { AiSizeSaveResponse } from "@/lib/layout-ai/api";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { checkLayoutRulesSpec, floorCellsWithinCap } from "@/lib/validate/layout";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { listMapItems } from "@/server/map-items/map-items";
import { readLayoutRows } from "./layout";

export type SizeSaveRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "layout_stale" }
  | { ok: false; status: 409; code: "layout_out_of_bounds"; min?: { w: number; h: number } };
export type SizeSaveResult = { ok: true; value: AiSizeSaveResponse } | SizeSaveRefusal;

/** Thrown inside the transaction to roll it back and answer with a domain refusal. */
class Abort extends Error {
  constructor(readonly refusal: SizeSaveRefusal) {
    super("abort");
  }
}

/**
 * D116: saves the room size confirmed in AI step 1 at once (`grid_w`, `grid_h`), audited as `room.layout_resize`.
 * One transaction under the room lock: stale check, minimum from the resolved layout, same-size no-op, floors
 * resized like the editor. Seats and fixtures never move. No occupancy, AI-setting or lease check.
 */
export async function saveRoomSize(
  pool: TxPool,
  scope: OrgScope,
  sub: string,
  roomId: string,
  value: { w: number; h: number; baseVersion: number },
): Promise<SizeSaveResult> {
  const { w, h } = value;
  try {
    const out = await withTx(pool, async (c): Promise<AiSizeSaveResponse> => {
      const { rows } = await orgQuery<{
        layout_version: number;
        code: string;
        grid_w: number | null;
        grid_h: number | null;
      }>(
        c,
        scope,
        "select layout_version, code, grid_w, grid_h from rooms where org_id = $1 and id = $2 for update",
        [roomId],
      );
      const room = rows[0];
      if (!room) throw new Abort({ ok: false, status: 404, code: "not_found" });
      if (room.layout_version !== value.baseVersion) {
        throw new Abort({ ok: false, status: 409, code: "layout_stale" });
      }
      const read = await readLayoutRows(c, scope, sub, roomId, "admin");
      if (!read) throw new Abort({ ok: false, status: 404, code: "not_found" });
      const items = (await listMapItems(c, scope, { includeHidden: true })).value.items;
      const specs = catalogSpecs(items, registrySpecs);
      const min = savedLayoutMinimum(read, specs);
      if (w < min.w || h < min.h) {
        throw new Abort({ ok: false, status: 409, code: "layout_out_of_bounds", min });
      }
      if (read.saved && w === room.grid_w && h === room.grid_h) {
        return { w, h, layoutVersion: room.layout_version, changed: false };
      }

      let floors: ReturnType<typeof resizeFloors> | null = null;
      let guard;
      if (read.saved) {
        floors = resizeFloors(read.layout.floors, { w: read.layout.w, h: read.layout.h }, { w, h });
        guard =
          checkLayoutRulesSpec(
            {
              w,
              h,
              floors,
              seats: read.layout.seats.map((s) => ({ ...s, shape: read.seatShapes[s.id] })),
              fixtures: read.layout.fixtures,
            },
            specs,
          ).ok && floorCellsWithinCap(floors, w, h);
      } else {
        guard = checkLayoutRulesSpec({ w, h, floors: [], seats: [], fixtures: [] }, specs).ok;
      }
      if (!guard) throw new Abort({ ok: false, status: 409, code: "layout_out_of_bounds" });

      const { rows: updated } = await orgQuery<{ layout_version: number }>(
        c,
        scope,
        `update rooms set grid_w = $3, grid_h = $4, floor_zones = coalesce($5::jsonb, floor_zones),
           layout_version = layout_version + 1, updated_at = now()
         where org_id = $1 and id = $2 returning layout_version`,
        [roomId, w, h, floors === null ? null : JSON.stringify(floors)],
      );
      const version = updated[0]!.layout_version;
      await writeAudit(c, scope, {
        actorSub: sub,
        action: "room.layout_resize",
        entity: "room",
        entityId: roomId,
        meta: {
          code: room.code,
          from:
            room.grid_w === null || room.grid_h === null ? null : `${room.grid_w}x${room.grid_h}`,
          to: `${w}x${h}`,
          version,
        },
      });
      return { w, h, layoutVersion: version, changed: true };
    });
    return { ok: true, value: out };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}
