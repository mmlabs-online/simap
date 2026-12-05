import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { diffMembers, type LocalMember } from "@/lib/members/sync-diff";
import type {
  MemberSyncCounts,
  MemberSyncMode,
  MemberSyncResponse,
  MemberSyncResult,
  MemberSyncState,
} from "@/lib/members/types";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readAllOrgMembers, type ReadDeps, type ReadFailure } from "./org-members";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type Db = TxPool & Query;

export type SyncDeps = Omit<ReadDeps, "orgId">;
export type SyncOutcome =
  | { ok: true; value: MemberSyncResponse }
  | { ok: false; kind: "sync_in_progress" | ReadFailure; retryAfterS?: number };

/** `auto` skips a sync whose last success is younger than a day; `now` (the button) after a minute. */
export const FRESH_SECONDS = { auto: 24 * 3600, now: 60 } as const;
const LEASE = "2 minutes";

type StateRow = {
  last_success_at: Date | null;
  last_attempt_at: Date | null;
  last_result: MemberSyncResult | null;
  last_counts: MemberSyncCounts | null;
};

const toState = (enabled: boolean, r: StateRow | undefined): MemberSyncState => ({
  enabled,
  lastSuccessAt: r?.last_success_at ? r.last_success_at.toISOString() : null,
  lastAttemptAt: r?.last_attempt_at ? r.last_attempt_at.toISOString() : null,
  lastResult: r?.last_result ?? null,
  counts: r?.last_counts ?? null,
});

export async function getSyncState(
  db: Query,
  scope: OrgScope,
  enabled: boolean,
): Promise<MemberSyncState> {
  const { rows } = await orgQuery<StateRow>(
    db,
    scope,
    `select last_success_at, last_attempt_at, last_result, last_counts
     from org_member_sync where org_id = $1`,
  );
  return toState(enabled, rows[0]);
}

const release = (db: Query, scope: OrgScope, result: MemberSyncResult | null) =>
  orgQuery(
    db,
    scope,
    `update org_member_sync
     set running_until = null,
         last_attempt_at = case when $2::text is null then last_attempt_at else now() end,
         last_result = coalesce($2::text, last_result), updated_at = now()
     where org_id = $1`,
    [result],
  );

/**
 * One member sync for the caller's org (D16 (b)): claim the per-org lease, read the whole member list from Identity
 * outside any transaction, then apply it in one transaction. A failed or partial read changes no member row.
 * Missing members are only marked `left_org_at` (D34), never deleted and never released.
 */
export async function runMemberSync(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  mode: MemberSyncMode,
  deps: SyncDeps,
): Promise<SyncOutcome> {
  // The select-from-subselect form satisfies orgQuery's org_id = $1 guard; org_id is always the scope org.
  const claim = await orgQuery<{ age_s: number | null }>(
    db,
    scope,
    `insert into org_member_sync (org_id, running_until)
     select o.org_id, now() + interval '${LEASE}' from (select $1::uuid as org_id) o where o.org_id = $1::uuid
     on conflict (org_id) do update
       set running_until = now() + interval '${LEASE}', updated_at = now()
       where org_member_sync.running_until is null or org_member_sync.running_until < now()
     returning extract(epoch from (now() - last_success_at))::float8 as age_s`,
  );
  if (!claim.rows[0]) return { ok: false, kind: "sync_in_progress" };
  const age = claim.rows[0].age_s;
  const stateAfter = async (ran: boolean): Promise<SyncOutcome> => ({
    ok: true,
    value: { ran, state: await getSyncState(db, scope, true) },
  });

  try {
    if (age !== null && age < FRESH_SECONDS[mode]) {
      await release(db, scope, null);
      return await stateAfter(false);
    }
    const read = await readAllOrgMembers({ ...deps, orgId: scope.orgId });
    if (!read.ok) {
      await release(db, scope, read.kind);
      return read.retryAfterS === undefined
        ? { ok: false, kind: read.kind }
        : { ok: false, kind: read.kind, retryAfterS: read.retryAfterS };
    }
    await withTx(db, async (c) => {
      const { rows } = await orgQuery<{
        id: string;
        sub: string;
        email: string;
        display_name: string;
        profile_confirmed_at: Date | null;
        left_org_at: Date | null;
        tier: Tier | null;
      }>(
        c,
        scope,
        `select id, sub, email, display_name, profile_confirmed_at, left_org_at, tier
         from members where org_id = $1 for update`,
      );
      const local: LocalMember[] = rows.map((r) => ({
        id: r.id,
        sub: r.sub,
        email: r.email,
        displayName: r.display_name,
        profileConfirmed: r.profile_confirmed_at !== null,
        leftOrgAt: r.left_org_at ? r.left_org_at.toISOString() : null,
        tier: r.tier,
      }));
      const diff = diffMembers(read.members, local);
      const audit = (action: string, entityId: string | null, meta: Record<string, unknown>) =>
        writeAudit(c, scope, {
          actorSub,
          action,
          entity: "member",
          entityId,
          meta: { source: "sync", ...meta },
        });

      // A row created by a first visit since the read wins (on conflict do nothing); only real inserts count.
      const created = diff.create.length
        ? (
            await orgQuery<{ id: string }>(
              c,
              scope,
              `insert into members (org_id, sub, email, display_name, tier)
               select o.org_id, x.sub, x.email, x.name, x.tier
               from (select $1::uuid as org_id) o,
                 unnest($2::uuid[], $3::text[], $4::text[], $5::text[]) as x(sub, email, name, tier)
               where o.org_id = $1::uuid
               on conflict (org_id, sub) do nothing returning id`,
              [
                diff.create.map((m) => m.sub),
                diff.create.map((m) => m.email),
                diff.create.map((m) => m.displayName),
                diff.create.map((m) => m.tier),
              ],
            )
          ).rows
        : [];
      for (const r of created) await audit("member.create", r.id, {});

      if (diff.update.length) {
        await orgQuery(
          c,
          scope,
          `update members m
           set email = coalesce(x.email, m.email), display_name = coalesce(x.name, m.display_name),
               updated_at = now()
           from unnest($2::uuid[], $3::text[], $4::text[]) as x(id, email, name)
           where m.org_id = $1 and m.id = x.id`,
          [
            diff.update.map((m) => m.id),
            diff.update.map((m) => m.email ?? null),
            diff.update.map((m) => m.displayName ?? null),
          ],
        );
        for (const u of diff.update) {
          await audit("member.update", u.id, {
            fields: [
              ...(u.email === undefined ? [] : ["email"]),
              ...(u.displayName === undefined ? [] : ["displayName"]),
            ],
          });
        }
      }

      // Role snapshot only (D127): silent, no audit row, no updated_at, counts unchanged.
      if (diff.tier.length) {
        await orgQuery(
          c,
          scope,
          `update members m set tier = x.tier
           from unnest($2::uuid[], $3::text[]) as x(id, tier)
           where m.org_id = $1 and m.id = x.id and m.tier is distinct from x.tier`,
          [diff.tier.map((t) => t.id), diff.tier.map((t) => t.tier)],
        );
      }

      const mark = async (rowsToMark: { id: string }[], left: boolean, action: string) => {
        if (!rowsToMark.length) return;
        await orgQuery(
          c,
          scope,
          `update members set left_org_at = ${left ? "now()" : "null"}, updated_at = now()
           where org_id = $1 and id = any($2::uuid[])`,
          [rowsToMark.map((m) => m.id)],
        );
        if (left) {
          await orgQuery(
            c,
            scope,
            "delete from push_subscriptions where org_id = $1 and member_id = any($2::uuid[])",
            [rowsToMark.map((m) => m.id)],
          );
        }
        for (const m of rowsToMark) await audit(action, m.id, {});
      };
      await mark(diff.leave, true, "member.left_org");
      await mark(diff.returned, false, "member.returned_to_org");

      const counts: MemberSyncCounts = {
        created: created.length,
        updated: diff.update.length,
        left: diff.leave.length,
        returned: diff.returned.length,
        total: read.members.length,
      };
      await writeAudit(c, scope, {
        actorSub,
        action: "member.sync",
        entity: "org",
        entityId: null,
        meta: { source: "sync", mode, ...counts },
      });
      await orgQuery(
        c,
        scope,
        `update org_member_sync
         set running_until = null, last_attempt_at = now(), last_success_at = now(), last_result = 'ok',
             last_counts = $2::jsonb, updated_at = now()
         where org_id = $1`,
        [JSON.stringify(counts)],
      );
    });
    return await stateAfter(true);
  } catch (err) {
    await release(db, scope, null).catch(() => {});
    throw err;
  }
}
