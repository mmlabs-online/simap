import "server-only";
import type { OrgScope } from "@/server/http/org-scope";
import { orgQuery } from "@/server/http/org-scope";
import { apiError } from "@/server/http/respond";
import { withTx, type TxPool } from "@/server/db/tx";

/** D201 (amends D114): per-org limits on AI calls. Constants, not config. */
export const AI_LIMITS = {
  probe: { max: 10, windowS: 60 },
  size: { max: 30, windowS: 3600 },
  generateDaily: { max: 50, windowS: 86_400 },
  generateConcurrent: 2,
} as const;

export type AiCallOp = "models" | "test" | "size";
export type AiLimit = { ok: true } | { ok: false; retryAfterS: number };

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** Models and test share one bucket; size has its own. */
function bucketOf(op: AiCallOp) {
  return op === "size"
    ? { name: "size", ops: ["size"], ...AI_LIMITS.size }
    : { name: "probe", ops: ["models", "test"], ...AI_LIMITS.probe };
}

/** Seconds until a row of the given age leaves the window; an integer, at least 1. */
export function retryAfterS(windowS: number, ageS: number): number {
  return Math.max(1, Math.ceil(windowS - ageS));
}

/** 429 `ai_rate_limited` with an integer `Retry-After` (never 401/403, R7). */
export function aiRateLimited(retryAfter: number): Response {
  const res = apiError(429, "ai_rate_limited");
  res.headers.set("Retry-After", String(retryAfter));
  return res;
}

/**
 * Checks and records one models / test / size call of the org in one transaction under a per-org-per-bucket lock, so
 * parallel calls cannot overshoot. A refused call writes nothing. DB clock only; no module state (holds across instances).
 */
export async function takeAiCall(pool: TxPool, scope: OrgScope, op: AiCallOp): Promise<AiLimit> {
  const b = bucketOf(op);
  return withTx(pool, async (client) => {
    await orgQuery(
      client,
      scope,
      `select pg_advisory_xact_lock(hashtextextended('simap.ai_calls:' || o.org_id::text || ':' || $2, 0))
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
      [b.name],
    );
    const r = await orgQuery<{ age: number }>(
      client,
      scope,
      `select extract(epoch from now() - created_at)::float8 as age from ai_call_log
       where org_id = $1 and op = any($2::text[]) and created_at > now() - make_interval(secs => $3::float8)
       order by created_at asc`,
      [b.ops, b.windowS],
    );
    if (r.rows.length >= b.max) {
      return {
        ok: false as const,
        retryAfterS: retryAfterS(b.windowS, r.rows[r.rows.length - b.max].age),
      };
    }
    await orgQuery(
      client,
      scope,
      `insert into ai_call_log (org_id, op) select o.org_id, $2 from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
      [op],
    );
    await orgQuery(
      client,
      scope,
      `delete from ai_call_log where org_id = $1 and created_at < now() - interval '1 day'`,
    );
    return { ok: true as const };
  });
}

/**
 * Generate limits, read-only: at most 2 live leases of the org at once, then at most 50 `layout` runs in the last
 * 24 h. Soft under a race (no lock before the lease; see the plan). DB clock only.
 */
export async function checkAiGenerate(db: Db, scope: OrgScope): Promise<AiLimit> {
  const l = await orgQuery<{ n: number; wait: number | null }>(
    db,
    scope,
    `select count(*)::int as n, extract(epoch from min(expires_at) - now())::float8 as wait
     from ai_layout_leases where org_id = $1 and expires_at > now()`,
  );
  const lease = l.rows[0];
  if (lease.n >= AI_LIMITS.generateConcurrent) {
    return { ok: false, retryAfterS: Math.max(1, Math.ceil(lease.wait ?? 1)) };
  }
  const { max, windowS } = AI_LIMITS.generateDaily;
  const r = await orgQuery<{ age: number }>(
    db,
    scope,
    `select extract(epoch from now() - created_at)::float8 as age from ai_layout_runs
     where org_id = $1 and step = 'layout' and created_at > now() - make_interval(secs => $2::float8)
     order by created_at asc`,
    [windowS],
  );
  if (r.rows.length >= max) {
    return { ok: false, retryAfterS: retryAfterS(windowS, r.rows[r.rows.length - max].age) };
  }
  return { ok: true };
}
