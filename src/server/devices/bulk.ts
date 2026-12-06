import "server-only";
import { runBulk, type BulkAction, type BulkReport, type BulkStep } from "@/lib/devices/bulk";
import type { AssignValue } from "@/lib/devices/types";
import { deviceImportAssigned } from "@/lib/notifications/build";
import { withTx } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { assignLocked, deleteLocked, placeDeviceLocked } from "./devices";
import { startReturnLocked, startTransferLocked, takeBackLocked } from "./handoffs";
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

/**
 * SIM-134 holder bulk actions. No tier parameter: every caller acts with the User rules, so a device the caller
 * does not hold is `not_found` (SIM-051) and a placement needs a seat the caller occupies.
 */
export async function bulkReturn(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  ids: readonly string[],
  v: { note: string | null },
): Promise<Result<BulkReport>> {
  const me = await actorMemberId(pool, scope, actorSub);
  if (me === null) return { ok: false, status: 422, code: "not_allowed" };
  const step = deviceStep(pool, "return", async (c, id) => {
    await startReturnLocked(c, scope, actorSub, "user", id, { kind: "return", note: v.note });
  });
  return { ok: true, value: await report("return", ids, step) };
}

export async function bulkTransfer(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  ids: readonly string[],
  v: { toMemberId: string; note: string | null },
): Promise<Result<BulkReport>> {
  const me = await actorMemberId(pool, scope, actorSub);
  if (me === null) return { ok: false, status: 422, code: "not_allowed" };
  if (v.toMemberId === me) return refuse(422, "invalid_recipient").refusal;
  const { rows } = await orgQuery<{ status: string }>(
    pool,
    scope,
    "select status from members where org_id = $1 and id = $2",
    [v.toMemberId],
  );
  if (rows[0]?.status !== "active") return refuse(422, "member_not_assignable").refusal;
  const step = deviceStep(
    pool,
    "transfer",
    async (c, id) => {
      await startTransferLocked(c, scope, actorSub, "user", id, {
        kind: "transfer",
        toMemberId: v.toMemberId,
        note: v.note,
      });
    },
    { stopOn: "member_not_assignable" },
  );
  return { ok: true, value: await report("transfer", ids, step) };
}

export async function bulkPlace(
  pool: Db,
  scope: OrgScope,
  actorSub: string,
  ids: readonly string[],
  v: { seatId: string | null; role: "primary" | "secondary" },
): Promise<Result<BulkReport>> {
  const me = await actorMemberId(pool, scope, actorSub);
  if (me === null) return { ok: false, status: 422, code: "not_allowed" };
  if (v.seatId !== null) {
    const { rows } = await orgQuery<{ occupant_id: string | null; disabled: boolean }>(
      pool,
      scope,
      `select s.occupant_id, r.disabled_at is not null as disabled
       from seats s join rooms r on r.org_id = s.org_id and r.id = s.room_id
       where s.org_id = $1 and s.id = $2`,
      [v.seatId],
    );
    if (!rows[0]) return refuse(422, "not_found").refusal;
    if (rows[0].disabled) return refuse(422, "room_disabled").refusal;
    if (rows[0].occupant_id !== me) return refuse(422, "seat_not_yours").refusal;
  }
  const step = deviceStep(
    pool,
    "place",
    (c, id) =>
      placeDeviceLocked(
        c,
        scope,
        actorSub,
        "user",
        id,
        { seatId: v.seatId, role: v.role, expectedSeatId: null },
        { expectFirstRead: true },
      ),
    { retry: "placement_changed" },
  );
  return { ok: true, value: await report("place", ids, step) };
}
