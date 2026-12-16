import type { ApiErrorBody } from "@/lib/api/error";
import { validateBuyTicketsBody } from "@/lib/validate/lottery-buy";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { buyTickets } from "@/server/lottery/buy";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateBuyTicketsBody(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await buyTickets(
      pool,
      ctx.scope,
      { sub: ctx.sub, access: ctx.access, tier: ctx.tier },
      v.value,
    );
    if (r.ok) return Response.json(r.value, { status: r.replay ? 200 : 201, headers: NO_STORE });
    if (r.code === "ticket_cap" || r.code === "draw_closed") {
      const body: ApiErrorBody =
        r.code === "ticket_cap"
          ? { error: { code: r.code, cap: r.cap, remaining: r.remaining } }
          : { error: { code: r.code, next: r.next } };
      return Response.json(body, { status: r.status, headers: NO_STORE });
    }
    return apiError(r.status, r.code);
  },
  { tier: "user" },
);
