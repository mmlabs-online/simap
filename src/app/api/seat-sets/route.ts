import { SEAT_SET_LIMITS } from "@/lib/seat-sets/types";
import { validateSeatSetCreate } from "@/lib/validate/seat-sets";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { createSeatSet } from "@/server/seat-sets/edit";
import { listSeatSets } from "@/server/seat-sets/seat-sets";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listSeatSets(pool, ctx.scope);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const POST = withAuth(
  async (req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, SEAT_SET_LIMITS.bodyBytes);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateSeatSetCreate(body.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const r = await createSeatSet(pool, ctx.scope, ctx.sub, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: 201, headers: NO_STORE });
  },
  { tier: "admin" },
);
