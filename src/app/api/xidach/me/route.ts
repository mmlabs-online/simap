import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readMyXidach } from "@/server/xidach/read";
import { xidachJson } from "@/server/xidach/respond";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

/** GAM-16: the caller's own xì dách state. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleXidachQuietly(pool, ctx.scope);
    return xidachJson(await readMyXidach(pool, ctx.scope, ctx));
  },
  { tier: "user" },
);
