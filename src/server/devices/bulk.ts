import "server-only";
import { runBulk, type BulkAction, type BulkReport, type BulkStep } from "@/lib/devices/bulk";
import type { AssignValue } from "@/lib/devices/types";
import { deviceImportAssigned } from "@/lib/notifications/build";
import { withTx } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { assignLocked, deleteLocked } from "./devices";
import { takeBackLocked } from "./handoffs";
import { txTimeout } from "./pg-error";
import { actorMemberId, inTx, refuse, type Db, type Query, type Result } from "./tx";

/** DEV-14 per-device transaction limits (code constants, as `IMPORT_TX_LIMITS`). */
export const BULK_TX_LIMITS = { statementTimeoutMs: 10_000, lockTimeoutMs: 5_000 };

type Core = (c: Query, id: string) => Promise<void>;

/** One transaction per device, as the single-device action writes it; refusals and timeouts become skips. */
function deviceStep(
  pool: Db,
  action: BulkAction,
  core: Core,
  opts: { stopOn?: string; retry?: string } = {},
): (id: string) => Promise<BulkStep> {
  const once = (id: string) =>
    inTx(pool, async (c) => {
      await c.query(
        "select set_config('statement_timeout', $1, true), set_config('lock_timeout', $2, true)",
        [String(BULK_TX_LIMITS.statementTimeoutMs), String(BULK_TX_LIMITS.lockTimeoutMs)],
      );
      await core(c, id);
    });
  return async (id) => {
    try {
      let r = await once(id);
      // the device moved between the first read and the lock: look again once (as the single take-back)
      if (!r.ok && opts.retry !== undefined && r.code === opts.retry) r = await once(id);
      if (r.ok) return { kind: "done" };
      return r.code === opts.stopOn
        ? { kind: "stop", code: r.code }
        : { kind: "skip", code: r.code };
    } catch (err) {
      const kind = txTimeout(err);
      if (kind === "lock") return { kind: "skip", code: "busy" };
      if (kind === "statement") {
        console.error(JSON.stringify({ event: "device_bulk_timeout", action }));
        return { kind: "stop", code: "busy" };
      }
      throw err;
    }
  };
}

async function report(
  action: BulkAction,
  ids: readonly string[],
  step: (id: string) => Promise<BulkStep>,
): Promise<BulkReport> {
  const { done, skipped } = await runBulk(ids, step);
  return { action, requested: ids.length, done, skipped };
}

/** DEV-14 Assign: the target member is checked once up front; the receiver gets one NTF-01 notification. */
export async function bulkAssign(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  ids: readonly string[],
  v: AssignValue,
): Promise<Result<BulkReport>> {
  const { rows } = await orgQuery<{ status: string }>(
    pool,
    scope,
    "select status from members where org_id = $1 and id = $2",
    [v.memberId],
  );
  if (rows[0]?.status !== "active") return refuse(422, "member_not_assignable").refusal;
  const r = await report(
    "assign",
    ids,
    deviceStep(pool, "assign", (c, id) => assignLocked(c, scope, actorSub, id, v), {
      stopOn: "member_not_assignable",
    }),
  );
  if (r.done.length > 0) {
    try {
      await withTx(pool, (c) =>
        writeNotifications(c, scope, actorSub, [
          deviceImportAssigned(v.memberId, r.done[0]!.id, r.done.length),
        ]),
      );
    } catch {
      console.error(JSON.stringify({ event: "device_bulk_notify_failed" }));
    }
  }
  return { ok: true, value: r };
}

/** DEV-14 Take back: the Admin return of DEV-09 per device; the actor needs a member row, as `takeBack`. */
export async function bulkTakeBack(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  ids: readonly string[],
): Promise<Result<BulkReport>> {
  const me = await actorMemberId(pool, scope, actorSub);
  if (me === null) return { ok: false, status: 422, code: "not_allowed" };
  const step = deviceStep(
    pool,
    "take_back",
    (c, id) => takeBackLocked(c, scope, actorSub, id, me),
    {
      retry: "placement_changed",
    },
  );
  return { ok: true, value: await report("take_back", ids, step) };
}

/** DEV-14 Delete: DEV-01 / D31 per device. */
export async function bulkDelete(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  ids: readonly string[],
): Promise<Result<BulkReport>> {
  const step = deviceStep(pool, "delete", (c, id) => deleteLocked(c, scope, actorSub, "admin", id));
  return { ok: true, value: await report("delete", ids, step) };
}
