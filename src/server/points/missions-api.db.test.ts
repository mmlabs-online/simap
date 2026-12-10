import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import {
  claimMission,
  closeMission,
  createMission,
  decideClaims,
  editMission,
  listManagedMissions,
  listMissions,
  listOwnClaims,
  readMissionDetail,
  withdrawClaim,
} from "./missions";
import { grantPoints } from "./grants";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Who = { id: string; sub: string };
const member = async (orgId: string): Promise<Who> => {
  const id = await addMember(pool, orgId);
  const { rows } = await pool.query("select sub from members where id = $1", [id]);
  return { id, sub: rows[0].sub };
};
const as = (w: Who, tier: "user" | "manager" | "admin" = "user") => ({
  sub: w.sub,
  tier,
  access: "member" as const,
});
const mgr = (w: Who) => as(w, "manager") as ReturnType<typeof as> & { tier: "manager" };
const adm = (w: Who) => as(w, "admin") as ReturnType<typeof as> & { tier: "admin" };

const setup = async (enabled = true) => {
  const { orgId, scope } = newOrg();
  if (enabled) {
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  }
  return { orgId, scope, creator: await member(orgId), other: await member(orgId) };
};
const input = (o: Record<string, unknown> = {}) => ({ title: "Survey", rewardPoints: 10, ...o });
const mk = async (s: Awaited<ReturnType<typeof setup>>, o: Record<string, unknown> = {}) => {
  const r = await createMission(pool, s.scope, mgr(s.creator), input(o) as never);
  if (!r.ok) throw new Error(`create failed: ${r.code}`);
  return r.value.mission.id;
};
const q = { limit: 50, before: null };
const count = async (orgId: string, table: string, where = "true") =>
  (
    await pool.query(`select count(*)::int as n from ${table} where org_id = $1 and ${where}`, [
      orgId,
    ])
  ).rows[0].n;
const code = (r: { ok: boolean }) => (r.ok ? "ok" : (r as unknown as { code: string }).code);

describe("points off", () => {
  it("every service returns 409 points_off and writes nothing", async () => {
    const s = await setup(false);
    const id = randomUUID();
    const off = { ok: false, status: 409, code: "points_off" };
    const rs = [
      await createMission(pool, s.scope, mgr(s.creator), input() as never),
      await editMission(pool, s.scope, mgr(s.creator), id, { title: "x" }),
      await closeMission(pool, s.scope, mgr(s.creator), id),
      await claimMission(pool, s.scope, as(s.other), id),
      await withdrawClaim(pool, s.scope, as(s.other), id),
      await listMissions(pool, s.scope, as(s.other), q),
      await listManagedMissions(pool, s.scope, mgr(s.creator), q),
      await listOwnClaims(pool, s.scope, as(s.other), q),
      await readMissionDetail(pool, s.scope, as(s.other), id),
      await decideClaims(pool, s.scope, mgr(s.creator), id, {
        decision: "approve",
        claimIds: [randomUUID()],
        note: null,
      }),
    ];
    for (const r of rs) expect(r).toEqual(off);
    expect(await count(s.orgId, "missions")).toBe(0);
    expect(await count(s.orgId, "audit_log")).toBe(0);
    expect(await count(s.orgId, "points_ledger")).toBe(0);
  });
});

describe("create", () => {
  it("per-grant cap by tier, no member, one audit row without text", async () => {
    const s = await setup();
    const ok = await createMission(
      pool,
      s.scope,
      mgr(s.creator),
      input({ rewardPoints: 50 }) as never,
    );
    expect(ok).toMatchObject({ ok: true, status: 201 });
    const over = await createMission(
      pool,
      s.scope,
      mgr(s.creator),
      input({ rewardPoints: 51 }) as never,
    );
    expect(over).toEqual({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "per_grant",
      cap: 50,
      remaining: null,
    });
    expect(
      await createMission(pool, s.scope, adm(s.creator), input({ rewardPoints: 500 }) as never),
    ).toMatchObject({ ok: true });
    expect(
      await createMission(pool, s.scope, adm(s.creator), input({ rewardPoints: 501 }) as never),
    ).toMatchObject({ code: "grant_limit", cap: 500 });
    const superAdmin = {
      sub: randomUUID(),
      tier: "admin" as const,
      access: "super_admin" as const,
    };
    expect(await createMission(pool, s.scope, superAdmin, input() as never)).toMatchObject({
      status: 422,
      code: "no_linked_member",
    });
    const rows = (
      await pool.query(
        "select action, entity, meta from audit_log where org_id = $1 and action = 'mission.create'",
        [s.orgId],
      )
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ entity: "missions", meta: null });
    if (ok.ok) {
      expect(ok.value.mission).toMatchObject({
        title: "Survey",
        status: "open",
        isMine: true,
        canManage: true,
        pendingCount: 0,
        createdBy: { id: s.creator.id },
        acceptsClaims: true,
      });
    }
  });
});

describe("edit", () => {
  it("audits changed field names only; no-op writes nothing; permissions; closed; max below taken", async () => {
    const s = await setup();
    const id = await mk(s, { maxClaimants: 2 });
    const r = await editMission(pool, s.scope, mgr(s.creator), id, {
      title: "New",
      rewardPoints: 20,
    });
    expect(r).toMatchObject({ ok: true, status: 200 });
    const audit = async (action: string) =>
      (
        await pool.query("select meta from audit_log where org_id = $1 and action = $2", [
          s.orgId,
          action,
        ])
      ).rows;
    expect(await audit("mission.edit")).toEqual([{ meta: { changed: ["title", "rewardPoints"] } }]);
    await editMission(pool, s.scope, mgr(s.creator), id, { title: "New", rewardPoints: 20 });
    expect(await audit("mission.edit")).toHaveLength(1);
    expect(code(await editMission(pool, s.scope, mgr(s.other), id, { title: "Z" }))).toBe(
      "not_allowed",
    );
    const big = await editMission(pool, s.scope, adm(s.other), id, { rewardPoints: 400 });
    expect(big).toMatchObject({ ok: true });
    expect(code(await editMission(pool, s.scope, mgr(s.creator), id, { rewardPoints: 400 }))).toBe(
      "grant_limit",
    );
    // max below takenCount is accepted and stops new claims
    const a = await member(s.orgId);
    const b = await member(s.orgId);
    await claimMission(pool, s.scope, as(a), id);
    await claimMission(pool, s.scope, as(b), id);
    const low = await editMission(pool, s.scope, mgr(s.creator), id, { maxClaimants: 1 });
    expect(low).toMatchObject({
      ok: true,
      value: { mission: { takenCount: 2, acceptsClaims: false } },
    });
    await closeMission(pool, s.scope, mgr(s.creator), id);
    expect(code(await editMission(pool, s.scope, mgr(s.creator), id, { title: "Q" }))).toBe(
      "mission_closed",
    );
    const m = (await pool.query("select title, reward_points from missions where id = $1", [id]))
      .rows[0];
    expect(m).toEqual({ title: "New", reward_points: 400 });
  });
});

describe("close", () => {
  it("closes once, repeat is a no-op, other Manager refused, row kept", async () => {
    const s = await setup();
    const id = await mk(s);
    expect(code(await closeMission(pool, s.scope, mgr(s.other), id))).toBe("not_allowed");
    const r = await closeMission(pool, s.scope, mgr(s.creator), id);
    expect(r).toMatchObject({ ok: true, value: { mission: { status: "closed" } } });
    expect(await closeMission(pool, s.scope, mgr(s.creator), id)).toMatchObject({
      ok: true,
      status: 200,
    });
    const rows = (
      await pool.query(
        "select action from audit_log where org_id = $1 and action = 'mission.close'",
        [s.orgId],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    const m = (await pool.query("select status, closed_at from missions where id = $1", [id]))
      .rows[0];
    expect(m.status).toBe("closed");
    expect(m.closed_at).not.toBeNull();
    expect(await closeMission(pool, s.scope, adm(s.other), id)).toMatchObject({ ok: true });
  });
});

describe("claim", () => {
  it("one claim per member, own mission, closed, due date, full", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimMission(pool, s.scope, as(s.other), id);
    expect(c).toMatchObject({
      ok: true,
      status: 201,
      value: { claim: { status: "pending", decidedAt: null, mission: { id, rewardPoints: 10 } } },
    });
    expect(code(await claimMission(pool, s.scope, as(s.other), id))).toBe("already_claimed");
    await withdrawClaim(pool, s.scope, as(s.other), id);
    expect(code(await claimMission(pool, s.scope, as(s.other), id))).toBe("already_claimed");
    expect(code(await claimMission(pool, s.scope, as(s.creator), id))).toBe("own_mission");

    const closed = await mk(s);
    await closeMission(pool, s.scope, mgr(s.creator), closed);
    expect(code(await claimMission(pool, s.scope, as(s.other), closed))).toBe("mission_closed");

    const today = workDateUtc7(new Date());
    const yest = (await pool.query("select ($1::date - 1)::text as d", [today])).rows[0].d;
    const past = await mk(s, { dueDate: today });
    await pool.query("update missions set due_date = $2 where id = $1", [past, yest]);
    expect(code(await claimMission(pool, s.scope, as(s.other), past))).toBe("mission_closed");
    const dueToday = await mk(s, { dueDate: today });
    expect(code(await claimMission(pool, s.scope, as(s.other), dueToday))).toBe("ok");

    const one = await mk(s, { maxClaimants: 1 });
    const a = await member(s.orgId);
    const b = await member(s.orgId);
    expect(code(await claimMission(pool, s.scope, as(a), one))).toBe("ok");
    expect(code(await claimMission(pool, s.scope, as(b), one))).toBe("mission_closed");
    await pool.query(
      "update mission_claims set status = 'rejected', decided_at = now() where mission_id = $1",
      [one],
    );
    expect(code(await claimMission(pool, s.scope, as(b), one))).toBe("ok");
  });

  it("removal-pending member and memberless caller are refused", async () => {
    const s = await setup();
    const id = await mk(s);
    const leaving = await member(s.orgId);
    await pool.query("update members set removal_requested_at = now() where id = $1", [leaving.id]);
    expect(await claimMission(pool, s.scope, as(leaving), id)).toMatchObject({
      code: "member_not_assignable",
    });
    const stranger = { sub: randomUUID(), tier: "user" as const, access: "member" as const };
    expect(await claimMission(pool, s.scope, stranger, id)).toMatchObject({
      code: "no_linked_member",
    });
    expect(await count(s.orgId, "mission_claims")).toBe(0);
  });

  it("a deactivated member is refused", async () => {
    const s = await setup();
    const id = await mk(s);
    await pool.query("update members set status = 'deactivated' where id = $1", [s.other.id]);
    expect(code(await claimMission(pool, s.scope, as(s.other), id))).toBe("member_not_assignable");
    expect(await count(s.orgId, "mission_claims")).toBe(0);
  });

  it("race: two members claim the last slot in parallel; one wins", async () => {
    const s = await setup();
    const id = await mk(s, { maxClaimants: 1 });
    const a = await member(s.orgId);
    const b = await member(s.orgId);
    const rs = await Promise.all([
      claimMission(pool, s.scope, as(a), id),
      claimMission(pool, s.scope, as(b), id),
    ]);
    expect(rs.map(code).sort()).toEqual(["mission_closed", "ok"]);
    expect(await count(s.orgId, "mission_claims")).toBe(1);
  });
});

describe("withdraw", () => {
  it("pending to withdrawn, repeat ok, approved refused, no own claim 404", async () => {
    const s = await setup();
    const id = await mk(s);
    expect(code(await withdrawClaim(pool, s.scope, as(s.other), id))).toBe("not_found");
    await claimMission(pool, s.scope, as(s.other), id);
    const w = await withdrawClaim(pool, s.scope, as(s.other), id);
    expect(w).toMatchObject({
      ok: true,
      value: { claim: { status: "withdrawn", decidedAt: null } },
    });
    expect(await withdrawClaim(pool, s.scope, as(s.other), id)).toMatchObject({
      ok: true,
      status: 200,
    });
    const id2 = await mk(s);
    await claimMission(pool, s.scope, as(s.other), id2);
    await pool.query(
      "update mission_claims set status = 'approved', decided_at = now() where mission_id = $1",
      [id2],
    );
    expect(code(await withdrawClaim(pool, s.scope, as(s.other), id2))).toBe("claim_not_pending");
  });
});

type S = Awaited<ReturnType<typeof setup>>;
const claimBy = async (s: S, missionId: string, who: Who) => {
  const r = await claimMission(pool, s.scope, as(who), missionId);
  if (!r.ok) throw new Error(`claim failed: ${r.code}`);
  return r.value.claim.id;
};
const decide = (
  s: S,
  who: ReturnType<typeof mgr> | ReturnType<typeof adm>,
  missionId: string,
  claimIds: string[],
  decision: "approve" | "reject" = "approve",
  note: string | null = null,
) => decideClaims(pool, s.scope, who, missionId, { decision, claimIds, note });
const ledger = async (orgId: string, where = "true") =>
  (
    await pool.query(
      `select id, member_id, amount, source, ref, reason, actor from points_ledger where org_id = $1 and ${where} order by ref`,
      [orgId],
    )
  ).rows;
const spend = async (s: S, amount: number, monthsAgo = 0) =>
  pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, created_at)
     values ($1, $2, $3, 'grant', $4, 'seed', $5, now() - ($6 || ' months')::interval)`,
    [s.orgId, s.other.id, amount, randomUUID(), s.creator.sub, String(monthsAgo * 2)],
  );

describe("decide", () => {
  it("approve writes one ledger row per claim; a re-send replays with the same ledger ids", async () => {
    const s = await setup();
    const id = await mk(s, { title: "Survey", rewardPoints: 10 });
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await claimBy(s, id, await member(s.orgId)));
    const r = await decide(s, mgr(s.creator), id, ids, "approve", "Thanks");
    expect(r).toMatchObject({ ok: true, status: 200, value: { requested: 3, remaining: 270 } });
    const rows = await ledger(s.orgId);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({
        source: "mission",
        amount: 10,
        reason: "Survey",
        actor: s.creator.sub,
      });
    }
    expect(rows.map((x) => x.ref).sort()).toEqual([...ids].sort());
    const claims = await pool.query(
      "select status, note, decided_by, decided_at from mission_claims where mission_id = $1",
      [id],
    );
    for (const c of claims.rows) {
      expect(c).toMatchObject({ status: "approved", note: "Thanks", decided_by: s.creator.id });
      expect(c.decided_at).not.toBeNull();
    }
    expect(await count(s.orgId, "audit_log", "action = 'mission.claim_decide'")).toBe(3);
    const first = r.ok ? r.value.done : [];
    const again = await decide(s, mgr(s.creator), id, ids);
    if (!again.ok) throw new Error("replay failed");
    expect(again.value.done.map((d) => d.replay)).toEqual([true, true, true]);
    expect(again.value.done.map((d) => d.ledgerEntryId)).toEqual(first.map((d) => d.ledgerEntryId));
    expect(again.value.remaining).toBe(270);
    expect(await ledger(s.orgId)).toHaveLength(3);
    expect(await count(s.orgId, "audit_log", "action = 'mission.claim_decide'")).toBe(3);
  });

  it("reject writes no ledger row; decisions are final", async () => {
    const s = await setup();
    const id = await mk(s);
    const a = await claimBy(s, id, await member(s.orgId));
    const b = await claimBy(s, id, await member(s.orgId));
    const r = await decide(s, mgr(s.creator), id, [a], "reject", "No");
    expect(r).toMatchObject({
      ok: true,
      value: { done: [{ id: a, ledgerEntryId: null, replay: false }], remaining: 300 },
    });
    expect(await ledger(s.orgId)).toHaveLength(0);
    expect(
      (await pool.query("select status, note from mission_claims where id = $1", [a])).rows[0],
    ).toEqual({ status: "rejected", note: "No" });
    const after = await decide(s, mgr(s.creator), id, [a]);
    expect(after).toMatchObject({ value: { skipped: [{ id: a, code: "not_pending" }] } });
    await decide(s, mgr(s.creator), id, [b]);
    const rej = await decide(s, mgr(s.creator), id, [b], "reject");
    expect(rej).toMatchObject({ value: { skipped: [{ id: b, code: "not_pending" }] } });
    expect(await ledger(s.orgId)).toHaveLength(1);
  });

  it("budget: over-budget claims are skipped, the rest apply; Admin has no budget; last month is not counted", async () => {
    const s = await setup();
    const id = await mk(s, { rewardPoints: 20 });
    await spend(s, 260);
    await spend(s, 200, 1);
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await claimBy(s, id, await member(s.orgId)));
    const r = await decide(s, mgr(s.creator), id, ids);
    expect(r).toMatchObject({
      ok: true,
      value: {
        skipped: [{ id: ids[2], code: "over_budget" }],
        remaining: 0,
      },
    });
    expect(r.ok && r.value.done.map((d) => d.id)).toEqual([ids[0], ids[1]]);
    expect(await ledger(s.orgId, "source = 'mission'")).toHaveLength(2);
    const admin = await member(s.orgId);
    const a = await decide(s, adm(admin), id, [ids[2]]);
    expect(a).toMatchObject({ ok: true, value: { remaining: null, done: [{ id: ids[2] }] } });
    expect((await ledger(s.orgId, `ref = '${ids[2]}'`))[0].actor).toBe(admin.sub);
  });

  it("budget race: a parallel grant and an approval cannot overspend", async () => {
    const s = await setup();
    const id = await mk(s, { rewardPoints: 20 });
    await spend(s, 260);
    const ids = [];
    for (let i = 0; i < 2; i++) ids.push(await claimBy(s, id, await member(s.orgId)));
    const [g, d] = await Promise.all([
      grantPoints(pool, s.scope, mgr(s.creator), {
        memberId: s.other.id,
        amount: 40,
        reason: "x",
        requestId: randomUUID(),
      }),
      decide(s, mgr(s.creator), id, ids),
    ]);
    expect(d.ok).toBe(true);
    const spent = (
      await pool.query(
        `select coalesce(sum(amount), 0)::int as n from points_ledger
         where org_id = $1 and actor = $2 and source in ('grant', 'mission')`,
        [s.orgId, s.creator.sub],
      )
    ).rows[0].n;
    expect(spent).toBeLessThanOrEqual(300);
    expect(g.ok || (d.ok && d.value.done.length === 2)).toBe(true);
  });

  it("claims stay decidable after the mission closes", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimBy(s, id, await member(s.orgId));
    await closeMission(pool, s.scope, mgr(s.creator), id);
    expect(await decide(s, mgr(s.creator), id, [c])).toMatchObject({
      ok: true,
      value: { done: [{ id: c, replay: false }] },
    });
  });

  it("permissions: other Manager refused, other Admin applies, own claim refused, memberless super-admin", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimBy(s, id, s.other);
    expect(await decide(s, mgr(s.other), id, [c])).toEqual({
      ok: false,
      status: 409,
      code: "not_allowed",
    });
    expect(await count(s.orgId, "points_ledger")).toBe(0);
    const demoted = await decide(s, as(s.creator, "user") as never, id, [c]);
    expect(code(demoted)).toBe("not_allowed");
    const admin = await member(s.orgId);
    const own = await claimBy(s, id, admin);
    expect(await decide(s, adm(admin), id, [own])).toMatchObject({
      value: { skipped: [{ id: own, code: "own_claim" }] },
    });
    expect(await decide(s, adm(admin), id, [c])).toMatchObject({
      value: { done: [{ id: c }], remaining: null },
    });
    const c2 = await claimBy(s, id, await member(s.orgId));
    const sup = { sub: randomUUID(), tier: "admin" as const, access: "super_admin" as const };
    const r = await decideClaims(pool, s.scope, sup, id, {
      decision: "approve",
      claimIds: [c2],
      note: null,
    });
    expect(r).toMatchObject({ ok: true, value: { done: [{ id: c2 }] } });
    expect(
      (await pool.query("select decided_by from mission_claims where id = $1", [c2])).rows[0],
    ).toEqual({ decided_by: null });
    expect((await ledger(s.orgId, `ref = '${c2}'`))[0].actor).toBe(sup.sub);
  });

  it("super-admin whose sub owns a member row cannot approve that member's own claim", async () => {
    const s = await setup();
    const id = await mk(s);
    const w = await member(s.orgId);
    const c = await claimBy(s, id, w);
    const sup = { sub: w.sub, tier: "admin" as const, access: "super_admin" as const };
    expect(
      await decideClaims(pool, s.scope, sup, id, {
        decision: "approve",
        claimIds: [c],
        note: null,
      }),
    ).toMatchObject({ value: { skipped: [{ id: c, code: "own_claim" }] } });
    expect(await count(s.orgId, "points_ledger")).toBe(0);
  });

  it("deactivated claimant: approve is skipped and stays pending, reject is done", async () => {
    const s = await setup();
    const id = await mk(s);
    const who = await member(s.orgId);
    const c = await claimBy(s, id, who);
    await pool.query("update members set status = 'deactivated' where id = $1", [who.id]);
    expect(await decide(s, mgr(s.creator), id, [c])).toMatchObject({
      value: { skipped: [{ id: c, code: "member_not_assignable" }] },
    });
    expect(
      (await pool.query("select status from mission_claims where id = $1", [c])).rows[0].status,
    ).toBe("pending");
    expect(await decide(s, mgr(s.creator), id, [c], "reject")).toMatchObject({
      value: { done: [{ id: c, replay: false }] },
    });
  });

  it("a claim id of another mission or another org is skipped not_found, the rest apply", async () => {
    const s = await setup();
    const t = await setup();
    const id = await mk(s);
    const otherMission = await mk(s);
    const mine = await claimBy(s, id, await member(s.orgId));
    const sameOrg = await claimBy(s, otherMission, await member(s.orgId));
    const foreignMission = await mk(t);
    const foreign = await claimBy(t, foreignMission, await member(t.orgId));
    const r = await decide(s, mgr(s.creator), id, [sameOrg, foreign, mine]);
    expect(r).toMatchObject({
      ok: true,
      value: {
        skipped: [
          { id: sameOrg, code: "not_found" },
          { id: foreign, code: "not_found" },
        ],
        done: [{ id: mine }],
      },
    });
    expect(await decide(s, mgr(s.creator), foreignMission, [foreign])).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(
      (await pool.query("select status from mission_claims where id = $1", [foreign])).rows[0]
        .status,
    ).toBe("pending");
    expect(await count(t.orgId, "points_ledger")).toBe(0);
  });
});

describe("mission claim notifications (SIM-188)", () => {
  const ntf = async (orgId: string, where = "true") =>
    (
      await pool.query(
        `select member_id, kind, entity_type, entity_id, payload from notifications
         where org_id = $1 and kind like 'mission_claim_%' and ${where} order by entity_id`,
        [orgId],
      )
    ).rows;

  it("approve writes one mission_claim_approved row per decided claim to the claimant", async () => {
    const s = await setup();
    const id = await mk(s, { title: "Survey", rewardPoints: 10 });
    const who = [await member(s.orgId), await member(s.orgId), await member(s.orgId)];
    const ids = [];
    for (const w of who) ids.push(await claimBy(s, id, w));
    await decide(s, mgr(s.creator), id, ids, "approve", "Thanks");
    const rows = await ntf(s.orgId);
    expect(rows).toHaveLength(3);
    for (const [i, claimId] of ids.entries()) {
      const row = rows.find((r) => r.entity_id === claimId);
      expect(row).toMatchObject({
        member_id: who[i].id,
        kind: "mission_claim_approved",
        entity_type: "points",
        payload: { mission: "Survey", amount: 10, excerpt: "Thanks" },
      });
    }
    expect(rows.some((r) => r.member_id === s.creator.id)).toBe(false);
  });

  it("reject writes one mission_claim_rejected row with the note excerpt", async () => {
    const s = await setup();
    const id = await mk(s);
    const w = await member(s.orgId);
    const c = await claimBy(s, id, w);
    await decide(s, mgr(s.creator), id, [c], "reject", "Not enough");
    expect(await ntf(s.orgId)).toEqual([
      {
        member_id: w.id,
        kind: "mission_claim_rejected",
        entity_type: "points",
        entity_id: c,
        payload: { mission: "Survey", excerpt: "Not enough" },
      },
    ]);
  });

  it("a replayed decide writes no second notification", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimBy(s, id, await member(s.orgId));
    await decide(s, mgr(s.creator), id, [c]);
    await decide(s, mgr(s.creator), id, [c]);
    expect(await ntf(s.orgId)).toHaveLength(1);
  });

  it("skipped claims write none", async () => {
    const s = await setup();
    const id = await mk(s, { rewardPoints: 50 });
    await spend(s, 220);
    const done = await claimBy(s, id, await member(s.orgId));
    await decide(s, mgr(s.creator), id, [done]);
    expect(await ntf(s.orgId)).toHaveLength(1);
    const own = await claimBy(s, id, s.other);
    const gone = await member(s.orgId);
    const left = await claimBy(s, id, gone);
    await pool.query("update members set left_org_at = now() where id = $1", [gone.id]);
    const over = await claimBy(s, id, await member(s.orgId));
    const r = await decide(s, mgr(s.creator), id, [randomUUID(), done, left, over]);
    expect(r).toMatchObject({ ok: true });
    const r2 = await decide(s, adm(s.other), id, [own]);
    expect(r2).toMatchObject({ ok: true, value: { skipped: [{ id: own, code: "own_claim" }] } });
    const codes = r.ok ? r.value.skipped.map((x) => x.code).sort() : [];
    expect(codes).toEqual(["member_not_assignable", "not_found", "over_budget"].sort());
    expect(await ntf(s.orgId)).toHaveLength(1);
  });

  it("an Admin rejecting their own claim writes no notification", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimBy(s, id, s.other);
    const r = await decide(s, adm(s.other), id, [c], "reject");
    expect(r).toMatchObject({ ok: true, value: { done: [{ id: c, replay: false }] } });
    expect(await ntf(s.orgId)).toHaveLength(0);
  });

  it("points off: decide refused and no notification", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimBy(s, id, await member(s.orgId));
    await pool.query("update points_settings set enabled = false where org_id = $1", [s.orgId]);
    const r = await decide(s, mgr(s.creator), id, [c]);
    expect(r).toMatchObject({ ok: false, status: 409, code: "points_off" });
    expect(await ntf(s.orgId)).toHaveLength(0);
  });

  it("another org's claim id is skipped and its claimant gets nothing", async () => {
    const s = await setup();
    const t = await setup();
    const id = await mk(s);
    const mine = await claimBy(s, id, await member(s.orgId));
    const tid = await mk(t);
    const foreign = await claimBy(t, tid, await member(t.orgId));
    const r = await decide(s, mgr(s.creator), id, [mine, foreign]);
    expect(r).toMatchObject({ ok: true, value: { skipped: [{ id: foreign, code: "not_found" }] } });
    expect(await ntf(t.orgId)).toHaveLength(0);
    expect(await ntf(s.orgId)).toHaveLength(1);
  });

  it("a decide that throws after the notification write leaves no notification row", async () => {
    const s = await setup();
    const id = await mk(s);
    const c = await claimBy(s, id, await member(s.orgId));
    const failing = {
      connect: async () => {
        const client = await pool.connect();
        return {
          query: (text: string, values?: unknown[]) => {
            if (text.includes("pg_notify")) throw new Error("boom");
            return client.query(text, values);
          },
          release: () => client.release(),
        };
      },
    };
    await expect(
      decideClaims(failing as never, s.scope, mgr(s.creator), id, {
        decision: "approve",
        claimIds: [c],
        note: null,
      }),
    ).rejects.toThrow("boom");
    expect(await ntf(s.orgId)).toHaveLength(0);
    expect(
      (await pool.query("select status from mission_claims where id = $1", [c])).rows[0].status,
    ).toBe("pending");
    expect(await ledger(s.orgId)).toHaveLength(0);
    expect(await count(s.orgId, "audit_log", "action = 'mission.claim_decide'")).toBe(0);
  });
});

describe("R6", () => {
  it("another org's mission id answers 404 and nothing is written", async () => {
    const a = await setup();
    const b = await setup();
    const foreign = await mk(b);
    const auditBefore = await count(b.orgId, "audit_log");
    const rs = [
      await readMissionDetail(pool, a.scope, as(a.other), foreign),
      await editMission(pool, a.scope, adm(a.creator), foreign, { title: "x" }),
      await closeMission(pool, a.scope, adm(a.creator), foreign),
      await claimMission(pool, a.scope, as(a.other), foreign),
      await withdrawClaim(pool, a.scope, as(a.other), foreign),
      await decide(a, adm(a.creator), foreign, [randomUUID()]),
    ];
    for (const r of rs) expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(await count(b.orgId, "audit_log")).toBe(auditBefore);
    expect(await count(b.orgId, "mission_claims")).toBe(0);
    const m = (await pool.query("select status, title from missions where id = $1", [foreign]))
      .rows[0];
    expect(m).toEqual({ status: "open", title: "Survey" });
    const list = await listMissions(pool, a.scope, as(a.other), q);
    expect(list).toMatchObject({ ok: true, value: { items: [] } });
  });
});

describe("lists", () => {
  it("open list, waiting, manage view, detail and my claims", async () => {
    const s = await setup();
    const open = await mk(s);
    const closed = await mk(s);
    await claimMission(pool, s.scope, as(s.other), open);
    await claimMission(pool, s.scope, as(s.other), closed);
    await closeMission(pool, s.scope, mgr(s.creator), closed);
    const third = await member(s.orgId);

    const asUser = await listMissions(pool, s.scope, as(s.other), q);
    expect(asUser).toMatchObject({ ok: true, value: { waiting: null } });
    if (asUser.ok) {
      expect(asUser.value.items.map((m) => m.id)).toEqual([open]);
      expect(asUser.value.items[0]).toMatchObject({
        canManage: false,
        isMine: false,
        pendingCount: null,
        myClaim: { status: "pending" },
      });
    }
    const asCreator = await listMissions(pool, s.scope, mgr(s.creator), q);
    expect(asCreator).toMatchObject({ ok: true, value: { waiting: 2 } });
    if (asCreator.ok) {
      expect(asCreator.value.items[0]).toMatchObject({
        canManage: true,
        isMine: true,
        pendingCount: 1,
      });
    }

    const mine = await listManagedMissions(pool, s.scope, mgr(s.creator), q);
    const theirs = await listManagedMissions(pool, s.scope, mgr(s.other), q);
    const all = await listManagedMissions(pool, s.scope, adm(third), q);
    const ids = (r: typeof mine) => (r.ok ? r.value.items.map((m) => m.id).sort() : []);
    expect(ids(mine)).toEqual([open, closed].sort());
    expect(ids(theirs)).toEqual([]);
    expect(ids(all)).toEqual([open, closed].sort());

    const dUser = await readMissionDetail(pool, s.scope, as(s.other), open);
    const dOther = await readMissionDetail(pool, s.scope, mgr(s.other), open);
    const dCreator = await readMissionDetail(pool, s.scope, mgr(s.creator), closed);
    expect(dUser).toMatchObject({ ok: true, value: { mission: { pendingClaims: null } } });
    expect(dOther).toMatchObject({ ok: true, value: { mission: { pendingClaims: null } } });
    expect(dCreator).toMatchObject({ ok: true, value: { mission: { status: "closed" } } });
    if (dCreator.ok) {
      expect(dCreator.value.mission.pendingClaims).toMatchObject([{ member: { id: s.other.id } }]);
    }

    await withdrawClaim(pool, s.scope, as(s.other), open);
    const mineClaims = await listOwnClaims(pool, s.scope, as(s.other), q);
    expect(mineClaims.ok && mineClaims.value.items.map((c) => c.status).sort()).toEqual([
      "pending",
      "withdrawn",
    ]);
    const none = await listOwnClaims(
      pool,
      s.scope,
      { sub: randomUUID(), tier: "user", access: "member" },
      q,
    );
    expect(none).toMatchObject({ ok: true, value: { items: [] } });
  });
});
