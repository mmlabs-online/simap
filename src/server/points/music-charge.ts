import "server-only";
import { musicChargePlan, type MusicChargePlan } from "@/lib/points/music-charge";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readMemberBalance } from "./balance";
import { insertLedgerRow } from "./ledger";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type MusicCharge = {
  memberId: string;
  /** The verified sub of the member (the ledger actor); never a request value. */
  actorSub: string;
  /** The browser request id (D168); the ledger key is `(member, source, ref)`. */
  ref: string;
  /** The track title. */
  reason: string;
  /** `queue` for an add, `upload` + `queue` for an upload. */
  parts: "queue" | "upload+queue";
  expectedPrice: number | null;
};

/** PTS-12 prices; no settings row is points off (PTS-02). */
export async function readMusicPrices(
  db: Db,
  scope: OrgScope,
): Promise<{ enabled: boolean; upload: number; queue: number; skip: number }> {
  const r = await orgQuery<{ enabled: boolean; upload: number; queue: number; skip: number }>(
    db,
    scope,
    `select enabled, music_upload_price as upload, music_queue_price as queue, music_skip_price as skip
     from points_settings where org_id = $1`,
  );
  return r.rows[0] ?? { enabled: false, upload: 0, queue: 0, skip: 0 };
}

/** The member row `for no key update` (PTS-01): serialises this member's spends, as the unlock does. */
export async function lockMemberForCharge(c: Db, scope: OrgScope, memberId: string): Promise<void> {
  await orgQuery(
    c,
    scope,
    "select 1 from members where org_id = $1 and id = $2 for no key update",
    [memberId],
  );
}

async function planOf(db: Db, scope: OrgScope, ch: MusicCharge): Promise<MusicChargePlan> {
  const p = await readMusicPrices(db, scope);
  const spend = p.enabled ? (await readMemberBalance(db, scope, ch.memberId)).spend : 0;
  return musicChargePlan({
    enabled: p.enabled,
    prices: ch.parts === "queue" ? { queue: p.queue } : { upload: p.upload, queue: p.queue },
    expectedPrice: ch.expectedPrice,
    spend,
  });
}

/**
 * Inside a transaction whose caller holds the member lock (`lockMemberForCharge`): plans the charge against the
 * balance read here and inserts the rows (ref = the request id). A refusal writes nothing.
 */
export async function chargeMusic(
  c: Db,
  scope: OrgScope,
  ch: MusicCharge,
): Promise<MusicChargePlan> {
  const plan = await planOf(c, scope, ch);
  if (!plan.ok) return plan;
  for (const row of plan.rows) {
    const led = await insertLedgerRow(c, scope, {
      memberId: ch.memberId,
      amount: row.amount,
      source: row.source,
      ref: ch.ref,
      reason: ch.reason,
      actor: ch.actorSub,
    });
    if (!led.inserted) throw new Error("music charge: ledger insert conflict");
  }
  return plan;
}

/** The same plan as `chargeMusic`, read only and without a lock: the cheap check before the Drive write. */
export function preflightMusicCharge(
  db: Db,
  scope: OrgScope,
  ch: MusicCharge,
): Promise<MusicChargePlan> {
  return planOf(db, scope, ch);
}

/**
 * A `music_refund` row of the queue price paid, one per item (ref = the item id, actor `system`, OQ-202). Never
 * throws: a failure is logged (event only) and the member support path covers it.
 */
export async function refundQueueCharge(
  db: Db,
  scope: OrgScope,
  r: { memberId: string; itemId: string; amount: number; reason: string },
): Promise<void> {
  try {
    await insertLedgerRow(db, scope, {
      memberId: r.memberId,
      amount: r.amount,
      source: "music_refund",
      ref: r.itemId,
      reason: r.reason,
      actor: "system",
    });
  } catch {
    console.error(JSON.stringify({ event: "music_refund_failed" }));
  }
}

export type MusicRefund = { memberId: string; itemId: string; trackId: string; amount: number };

/**
 * The shared refund writer (OQ-195, PTS-12): one `music_refund` row per entry (ref = the item id, actor `system`,
 * reason = the track title, null when the track row is gone). One statement, so atomic on the pool or a transaction
 * client. Amounts of 0 are dropped; a deactivated member gets nothing; a repeat item id writes nothing (the ledger
 * key). Never logs: the caller decides.
 */
export async function writeMusicRefunds(
  db: Db,
  scope: OrgScope,
  list: MusicRefund[],
): Promise<{ written: number }> {
  const l = list.filter((r) => r.amount > 0);
  if (l.length === 0) return { written: 0 };
  const r = await orgQuery(
    db,
    scope,
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
     select $1, x.member_id, x.amount, 'music_refund', x.item_id::text, t.title, 'system'
     from unnest($2::uuid[], $3::int[], $4::uuid[], $5::uuid[]) as x(member_id, amount, item_id, track_id)
     join members m on m.org_id = $1 and m.id = x.member_id and m.status = 'active'
     left join music_tracks t on t.org_id = $1 and t.id = x.track_id
     on conflict do nothing
     returning id`,
    [
      l.map((x) => x.memberId),
      l.map((x) => x.amount),
      l.map((x) => x.itemId),
      l.map((x) => x.trackId),
    ],
  );
  return { written: r.rows.length };
}
