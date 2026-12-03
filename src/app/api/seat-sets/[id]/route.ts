import type { ApiErrorBody } from "@/lib/api/error";
import { SEAT_SET_LIMITS } from "@/lib/seat-sets/types";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { validateSeatSetPatch } from "@/lib/validate/seat-sets";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { updateSeatSet } from "@/server/seat-sets/edit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const inUse = (rooms: number) =>
  Response.json({ error: { code: "item_in_use", rooms } } satisfies ApiErrorBody, {
    status: 409,
    headers: NO_STORE,
  });

export const PATCH = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, SEAT_SET_LIMITS.bodyBytes);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateSeatSetPatch(body.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const r = await updateSeatSet(pool, ctx.scope, ctx.sub, id, v.value);
    if (!r.ok) return r.code === "item_in_use" ? inUse(r.rooms ?? 0) : apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "admin" },
);
