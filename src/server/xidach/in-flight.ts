import "server-only";
import { apiError } from "@/server/http/respond";
import { BATTLE_WRITES, createBattleGate } from "@/server/pet-battle/in-flight";

/* GAM-15 *Refusals*: one member's xì dách writes run one at a time, with a budget of their own. Per process. */

declare global {
  var __simapXidachGate: ReturnType<typeof createBattleGate> | undefined;
}

/** Runs a xì dách write under the caller's budget; `ctx` is the verified token's, one budget for every write. */
export async function asXidachWrite(
  ctx: { sub: string; scope: { orgId: string } },
  fn: () => Promise<Response>,
): Promise<Response> {
  // On globalThis, so route bundles and dev reloads share one.
  const gate = (globalThis.__simapXidachGate ??= createBattleGate(BATTLE_WRITES));
  const r = await gate.run(`${ctx.scope.orgId}:${ctx.sub}`, fn);
  if (r.ran) return r.value;
  const res = apiError(429, "too_many_xidach_requests");
  res.headers.set("Retry-After", "1");
  return res;
}
