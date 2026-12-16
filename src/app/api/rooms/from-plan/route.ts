import { createHash } from "node:crypto";
import type { ApiErrorBody } from "@/lib/api/error";
import { PLAN_IMAGE_LIMITS } from "@/lib/validate/plan-image";
import { ROOM_FROM_PLAN_BODY_MAX, parseRoomFromPlanBody } from "@/lib/validate/room-from-plan";
import { validateStaticImage } from "@/lib/validate/static-image";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJsonBody } from "@/server/request/read-json";
import { createRoomFromPlan } from "@/server/rooms/from-plan";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function badRequest(field: string): Response {
  const body: ApiErrorBody = { error: { code: "invalid_request", field } };
  return Response.json(body, { status: 400, headers: NO_STORE });
}

/**
 * LAY-08 phase 3 (D203, D204): create a room from a floor plan (Admin) in one transaction, from a suggest run of this
 * Admin (`POST /api/rooms/plan-suggest`). Base64 JSON body `{ runId, roomId, code, name, floor?, description?, w, h, image }`.
 * Every input check (400, 422) comes before the pool and any row; the image is stripped like `PUT plan-image` and must
 * hash to the run's. 201 on create, 200 on a repeat of the same confirm.
 */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJsonBody(req, ROOM_FROM_PLAN_BODY_MAX);
    if (!json.ok) {
      return json.reason === "too_large" ? apiError(422, "image_too_large") : badRequest("body");
    }
    const v = parseRoomFromPlanBody(json.body);
    if (!v.ok) return v.status === 400 ? badRequest(v.field) : apiError(422, v.code);
    const img = validateStaticImage(v.value.bytes, v.value.type, PLAN_IMAGE_LIMITS);
    if (!img.ok) return apiError(422, img.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const bytes = Buffer.from(img.bytes.buffer, img.bytes.byteOffset, img.bytes.byteLength);
    const r = await createRoomFromPlan(
      pool,
      ctx.scope,
      ctx.sub,
      {
        runId: v.value.runId,
        roomId: v.value.roomId,
        room: v.value.room,
        w: v.value.w,
        h: v.value.h,
      },
      {
        mime: img.mime,
        width: img.width,
        height: img.height,
        bytes,
        sha256: createHash("sha256").update(bytes).digest(),
      },
    );
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: r.created ? 201 : 200, headers: NO_STORE });
  },
  { tier: "admin" },
);
