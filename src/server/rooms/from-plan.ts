import "server-only";
import { AI_MIN_GRID } from "@/lib/layout-ai/size-fit";
import { keptFlags, type RoomFromPlanResponse } from "@/lib/rooms/from-plan";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";
import type { RoomCreateValue } from "@/lib/validate/room";
import { putPlanImageTx, readPlanImageMeta } from "@/server/layout/plan-image";
import { withTx } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { insertRoomTx, loadRoom, type Db } from "./rooms";
import { roomConflict } from "./pg-error";

export type FromPlanResult =
  | { ok: true; created: boolean; value: RoomFromPlanResponse }
  | { ok: false; status: 422; code: "ai_run_invalid" }
  | { ok: false; status: 409; code: "plan_image_changed" | "room_code_taken" };

const invalid = { ok: false, status: 422, code: "ai_run_invalid" } as const;
const changed = { ok: false, status: 409, code: "plan_image_changed" } as const;
const taken = { ok: false, status: 409, code: "room_code_taken" } as const;

const sizeOk = (n: unknown, min: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= LAYOUT_LIMITS.grid;

/**
 * LAY-08 phase 3 (D203, D204): create the room, its grid size and plan image v1 in ONE transaction from a suggest run.
 * Everything that decides is read from server rows, never from the request: the run (this org, this actor, `size`,
 * `ok`, recorded for exactly `roomId`, at most 60 min old by the DB clock) joined to its suggest audit row (`newRoom`,
 * `roomId`, `suggest`), which gives the grid size and the `kept` baseline, and its recorded image sha256, which must
 * equal the stripped bytes. The run is used once: the `room.create` audit row with `meta.runId` is the mark, so a
 * repeat by the same actor returns the room (even after expiry) and any other actor, or a deleted room, is 422. An
 * advisory lock on org + run serializes twins. No reserved id without such a run is ever created.
 */
export async function createRoomFromPlan(
  pool: Db,
  scope: OrgScope,
  sub: string,
  v: { runId: string; roomId: string; room: RoomCreateValue },
  img: { mime: string; width: number; height: number; bytes: Buffer; sha256: Buffer },
): Promise<FromPlanResult> {
  try {
    return await withTx(pool, async (c): Promise<FromPlanResult> => {
      await orgQuery(
        c,
        scope,
        `select pg_advisory_xact_lock(hashtextextended('simap.room_from_plan:' || o.org_id::text || ':' || $2, 0))
         from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
        [v.runId],
      );
      const { rows: used } = await orgQuery<{ actor_sub: string }>(
        c,
        scope,
        `select actor_sub from audit_log
          where org_id = $1 and entity = 'room' and entity_id = $2 and action = 'room.create'
            and meta->>'runId' = $3 limit 1`,
        [v.roomId, v.runId],
      );
      if (used[0]) {
        if (used[0].actor_sub !== sub) return invalid;
        const { rows: g } = await orgQuery<{ w: number; h: number }>(
          c,
          scope,
          "select grid_w as w, grid_h as h from rooms where org_id = $1 and id = $2",
          [v.roomId],
        );
        if (!g[0]) return invalid;
        return {
          ok: true,
          created: false,
          value: {
            room: await loadRoom(c, scope, v.roomId),
            grid: g[0],
            planImage: await readPlanImageMeta(c, scope, v.roomId),
          },
        };
      }
      const { rows } = await orgQuery<{ image_sha256: Buffer | null; suggest: unknown }>(
        c,
        scope,
        `select r.image_sha256, a.meta->'suggest' as suggest
           from ai_layout_runs r
           join audit_log a on a.org_id = r.org_id and a.entity = 'ai_layout_run' and a.entity_id = r.id
                           and a.action = 'ai_layout.generated'
          where r.org_id = $1 and r.id = $2 and r.room_id = $3 and r.actor_sub = $4
            and r.step = 'size' and r.outcome = 'ok' and r.created_at > now() - interval '60 minutes'
            and a.meta->>'newRoom' = 'true' and a.meta->>'roomId' = $3::text
          limit 1`,
        [v.runId, v.roomId, sub],
      );
      const run = rows[0];
      const s = run?.suggest as { w?: unknown; h?: unknown } | null | undefined;
      if (!run || !s || !sizeOk(s.w, AI_MIN_GRID.w) || !sizeOk(s.h, AI_MIN_GRID.h)) return invalid;
      if (!run.image_sha256 || !run.image_sha256.equals(img.sha256)) return changed;
      const { w, h } = s;
      await insertRoomTx(c, scope, sub, v.room, {
        id: v.roomId,
        w,
        h,
        meta: {
          source: "floor_plan",
          runId: v.runId,
          w,
          h,
          kept: keptFlags(run.suggest, { ...v.room, w, h }),
        },
      });
      const planImage = await putPlanImageTx(c, scope, sub, v.roomId, img);
      if (!planImage) throw new Error("plan image store lost the new room");
      return {
        ok: true,
        created: true,
        value: { room: await loadRoom(c, scope, v.roomId), grid: { w, h }, planImage },
      };
    });
  } catch (err) {
    if (roomConflict(err)) return taken;
    throw err;
  }
}
