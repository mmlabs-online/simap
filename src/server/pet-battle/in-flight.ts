import "server-only";
import { apiError } from "@/server/http/respond";

/*
 * GAM-09 *Requests at once* (SIM-274): one member's battle writes run one at a time, so parallel requests cannot hold
 * several of the shared database connections. Waiting holds none. Per process: N instances allow N per member.
 */

export const BATTLE_WRITES = { running: 1, waiting: 4, waitMs: 5000 } as const;

export type GateResult<T> = { ran: true; value: T } | { ran: false };

/** A queued caller's turn: true hands it the running slot. */
type Waiter = (turn: boolean) => void;

export function createBattleGate(limits: { running: number; waiting: number; waitMs: number }) {
  /** Only keys with a request in progress. */
  const keys = new Map<string, { running: number; queue: Waiter[] }>();

  async function run<T>(key: string, fn: () => Promise<T>): Promise<GateResult<T>> {
    let entry = keys.get(key);
    if (!entry) keys.set(key, (entry = { running: 0, queue: [] }));
    const { queue } = entry;
    if (entry.running < limits.running) {
      entry.running += 1;
    } else {
      if (queue.length >= limits.waiting) return { ran: false };
      const turn = await new Promise<boolean>((resolve) => {
        const waiter: Waiter = (ok) => {
          clearTimeout(timer);
          resolve(ok);
        };
        const timer = setTimeout(() => {
          queue.splice(queue.indexOf(waiter), 1);
          resolve(false);
        }, limits.waitMs);
        queue.push(waiter);
      });
      if (!turn) return { ran: false };
    }
    try {
      return { ran: true, value: await fn() };
    } finally {
      const next = queue.shift();
      if (next) next(true);
      else if (--entry.running === 0) keys.delete(key);
    }
  }

  return { run, size: () => keys.size };
}

declare global {
  var __simapBattleGate: ReturnType<typeof createBattleGate> | undefined;
}

/** Runs a battle write under the caller's own budget; `ctx` is the verified token's, one budget for all five writes. */
export async function asBattleWrite(
  ctx: { sub: string; scope: { orgId: string } },
  fn: () => Promise<Response>,
): Promise<Response> {
  // On globalThis, so route bundles and dev reloads share one.
  const gate = (globalThis.__simapBattleGate ??= createBattleGate(BATTLE_WRITES));
  const r = await gate.run(`${ctx.scope.orgId}:${ctx.sub}`, fn);
  if (r.ran) return r.value;
  const res = apiError(429, "too_many_battle_requests");
  res.headers.set("Retry-After", "1");
  return res;
}
