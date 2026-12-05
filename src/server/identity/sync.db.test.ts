import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addDevice,
  addMember,
  addRoom,
  addSeat,
  assertTestDb,
  newOrg,
  testPool,
} from "@/test/db/fixtures";
import { listMembers } from "@/server/members/manage";
import { getOrCreateMember } from "@/server/members/members";
import { runMemberSync, type SyncDeps } from "./sync";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const CANARY = `mmak_0123456789abcdef_${"K".repeat(43)}`;
const ACTOR = randomUUID();
type Up = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  status: string;
  org_roles?: string[];
};
const up = (
  sub: string,
  email: string | null,
  name: string | null = null,
  status = "active",
): Up => ({
  user_id: sub,
  email,
  display_name: name,
  status,
});
/** A fake Identity: serves `list` in pages of 100; `fail` makes the given 0-based page answer 500. */
const deps = (
  list: Up[],
  opts: { fail?: number; onFetch?: () => Promise<void> } = {},
): SyncDeps => ({
  issuer: "https://api.mmlabs.online",
  credential: CANARY,
  fetchFn: (async (url: string) => {
    await opts.onFetch?.();
    const offset = Number(new URL(url).searchParams.get("offset"));
    if (opts.fail !== undefined && offset / 100 === opts.fail) {
      return new Response("{}", { status: 500 });
    }
    return new Response(JSON.stringify({ items: list.slice(offset, offset + 100) }));
  }) as unknown as typeof fetch,
});
const n = async (sql: string, v: unknown[]) => (await pool.query(sql, v)).rows[0].n as number;
const nMembers = (org: string) =>
  n("select count(*)::int as n from members where org_id = $1", [org]);
const audits = (org: string, action: string) =>
  n("select count(*)::int as n from audit_log where org_id = $1 and action = $2", [org, action]);
const ok = (r: Awaited<ReturnType<typeof runMemberSync>>) => {
  if (!r.ok) throw new Error(`refused: ${r.kind}`);
  return r.value;
};
const SUBS = Array.from({ length: 4 }, (_, i) => `00000000-0000-4000-8000-00000000010${i}`);

describe("member sync (db)", () => {
  it("creates members for upstream active users with no row; listed, and first visit returns the same row", async () => {
    const { orgId, scope } = newOrg();
    const list = [
      up(SUBS[0], "nguyen.van.a@simap.example", "Nguyễn Văn A"),
      up(SUBS[1], "tran@simap.example"),
      up(SUBS[2], null, null, "disabled"),
    ];
    const r = ok(await runMemberSync(pool, scope, ACTOR, "now", deps(list)));
    expect(r.ran).toBe(true);
    expect(r.state).toMatchObject({
      enabled: true,
      lastResult: "ok",
      counts: { created: 2, updated: 0, left: 0, returned: 0, total: 3 },
    });
    expect(await nMembers(orgId)).toBe(2);
    const page = await listMembers(pool, scope, ACTOR, "manager", { status: "all", limit: 50 });
    expect(page.items.map((m) => m.displayName).sort()).toEqual(["Nguyễn Văn A", "tran"]);
    expect(page.items[0].leftOrgAt).toBeNull();
    const first = await getOrCreateMember(pool, scope, {
      sub: SUBS[0],
      email: "nguyen.van.a@simap.example",
    });
    expect(first).toMatchObject({
      ok: true,
      value: { displayName: "Nguyễn Văn A", needsProfile: true },
    });
    expect(await nMembers(orgId)).toBe(2);
  });

  it("audit: per-change rows with source sync, one member.sync summary, no email", async () => {
    const { orgId, scope } = newOrg();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, 'old@simap.example', 'old')",
      [orgId, SUBS[1]],
    );
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, 'gone@simap.example', 'gone')",
      [orgId, SUBS[2]],
    );
    ok(
      await runMemberSync(
        pool,
        scope,
        ACTOR,
        "now",
        deps([up(SUBS[0], "new@simap.example"), up(SUBS[1], "old@simap.example", "Old Name")]),
      ),
    );
    expect(await audits(orgId, "member.create")).toBe(1);
    expect(await audits(orgId, "member.update")).toBe(1);
    expect(await audits(orgId, "member.left_org")).toBe(1);
    expect(await audits(orgId, "member.sync")).toBe(1);
    const { rows } = await pool.query("select actor_sub, meta from audit_log where org_id = $1", [
      orgId,
    ]);
    expect(rows.every((r) => r.actor_sub === ACTOR && r.meta.source === "sync")).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("simap.example");
    expect(rows.find((r) => r.meta.mode)?.meta).toMatchObject({
      created: 1,
      updated: 1,
      left: 1,
      total: 2,
    });
  });

  it("marks absent members left, keeps their seats and devices; a returning member has left_org_at cleared", async () => {
    const { orgId, scope } = newOrg();
    const stay = await addMember(pool, orgId);
    const stayRow = (await pool.query("select sub, email from members where id = $1", [stay]))
      .rows[0];
    const leaver = await addMember(pool, orgId);
    const room = await addRoom(pool, orgId, "R1", { seatCounter: 1 });
    const seat = await addSeat(pool, orgId, room, "R1", 1, { occupantId: leaver });
    const device = await addDevice(pool, orgId, leaver, seat, "primary");
    const keep = up(stayRow.sub, stayRow.email);
    const r1 = ok(await runMemberSync(pool, scope, ACTOR, "now", deps([keep])));
    expect(r1.state.counts).toMatchObject({ left: 1, created: 0 });
    const left = (
      await pool.query("select left_org_at, status from members where id = $1", [leaver])
    ).rows[0];
    expect(left.left_org_at).not.toBeNull();
    expect(left.status).toBe("active");
    expect(
      await n("select count(*)::int as n from seats where id = $1 and occupant_id = $2", [
        seat,
        leaver,
      ]),
    ).toBe(1);
    expect(
      await n(
        "select count(*)::int as n from devices where id = $1 and owner_id = $2 and seat_id = $3",
        [device, leaver, seat],
      ),
    ).toBe(1);
    // a second sync marks nobody again
    await pool.query(
      "update org_member_sync set last_success_at = now() - interval '1 hour' where org_id = $1",
      [orgId],
    );
    const r2 = ok(await runMemberSync(pool, scope, ACTOR, "now", deps([keep])));
    expect(r2.state.counts).toMatchObject({ left: 0, returned: 0 });
    const sub = (await pool.query("select sub, email from members where id = $1", [leaver]))
      .rows[0];
    await pool.query(
      "update org_member_sync set last_success_at = now() - interval '1 hour' where org_id = $1",
      [orgId],
    );
    const r3 = ok(
      await runMemberSync(pool, scope, ACTOR, "now", deps([keep, up(sub.sub, sub.email)])),
    );
    expect(r3.state.counts).toMatchObject({ returned: 1, left: 0 });
    expect(
      (await pool.query("select left_org_at from members where id = $1", [leaver])).rows[0]
        .left_org_at,
    ).toBeNull();
    expect(await audits(orgId, "member.returned_to_org")).toBe(1);
  });

  it("sync leave deletes that member's push subscriptions; the staying member's are unaffected", async () => {
    const { orgId, scope } = newOrg();
    const stay = await addMember(pool, orgId);
    const stayRow = (await pool.query("select sub, email from members where id = $1", [stay]))
      .rows[0];
    const leaver = await addMember(pool, orgId);
    for (const [m, ep] of [
      [stay, "s"],
      [leaver, "l"],
    ]) {
      await pool.query(
        "insert into push_subscriptions (org_id, member_id, endpoint, p256dh, auth) values ($1, $2, $3, 'k', 'a')",
        [orgId, m, `https://fcm.googleapis.com/${randomUUID()}-${ep}`],
      );
    }
    ok(await runMemberSync(pool, scope, ACTOR, "now", deps([up(stayRow.sub, stayRow.email)])));
    const rows = (
      await pool.query("select member_id from push_subscriptions where org_id = $1", [orgId])
    ).rows;
    expect(rows.map((r) => r.member_id)).toEqual([stay]);
  });

  it("upstream failure on page 2 leaves members unchanged, records last_result, releases the lease", async () => {
    const { orgId, scope } = newOrg();
    const old = await addMember(pool, orgId);
    const many = Array.from({ length: 150 }, (_, i) =>
      up(`00000000-0000-4000-8000-${String(2000 + i).padStart(12, "0")}`, `u${i}@simap.example`),
    );
    const r = await runMemberSync(pool, scope, ACTOR, "now", deps(many, { fail: 1 }));
    expect(r).toEqual({ ok: false, kind: "identity_unavailable" });
    expect(await nMembers(orgId)).toBe(1);
    expect(
      (await pool.query("select left_org_at from members where id = $1", [old])).rows[0]
        .left_org_at,
    ).toBeNull();
    const s = (await pool.query("select * from org_member_sync where org_id = $1", [orgId]))
      .rows[0];
    expect(s).toMatchObject({
      running_until: null,
      last_result: "identity_unavailable",
      last_success_at: null,
    });
    expect(s.last_attempt_at).not.toBeNull();
    // and the next attempt can claim the lease and succeed with all 150 + keep the old one as left
    ok(await runMemberSync(pool, scope, ACTOR, "now", deps(many)));
    expect(await nMembers(orgId)).toBe(151);
  });

  it("first-visit race: a row inserted between the read and the insert -> no duplicate, no error", async () => {
    const { orgId, scope } = newOrg();
    let injected = false;
    const racing = {
      query: pool.query.bind(pool),
      connect: async () => {
        const c = await pool.connect();
        return {
          query: async (t: string, v?: unknown[]) => {
            if (!injected && /insert into members/.test(t)) {
              injected = true;
              await pool.query(
                "insert into members (org_id, sub, email, display_name) values ($1, $2, 'race@simap.example', 'race')",
                [orgId, SUBS[0]],
              );
            }
            return c.query(t, v);
          },
          release: () => c.release(),
        };
      },
    } as unknown as Parameters<typeof runMemberSync>[0];
    const r = ok(
      await runMemberSync(
        racing,
        scope,
        ACTOR,
        "now",
        deps([up(SUBS[0], "race@simap.example"), up(SUBS[1], "b@simap.example")]),
      ),
    );
    expect(injected).toBe(true);
    expect(r.state.counts).toMatchObject({ created: 1, total: 2 });
    expect(await nMembers(orgId)).toBe(2);
    expect(await audits(orgId, "member.create")).toBe(1);
  });

  it("lease: a second claim is refused while running and allowed after running_until passes", async () => {
    const { orgId, scope } = newOrg();
    await pool.query(
      "insert into org_member_sync (org_id, running_until) values ($1, now() + interval '1 minute')",
      [orgId],
    );
    expect(await runMemberSync(pool, scope, ACTOR, "now", deps([]))).toEqual({
      ok: false,
      kind: "sync_in_progress",
    });
    await pool.query(
      "update org_member_sync set running_until = now() - interval '1 second' where org_id = $1",
      [orgId],
    );
    ok(await runMemberSync(pool, scope, ACTOR, "now", deps([up(SUBS[0], "a@simap.example")])));
    expect(await nMembers(orgId)).toBe(1);
    expect(
      (await pool.query("select running_until from org_member_sync where org_id = $1", [orgId]))
        .rows[0].running_until,
    ).toBeNull();
  });

  it("two concurrent syncs: one runs, the other gets sync_in_progress", async () => {
    const { scope } = newOrg();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = runMemberSync(
      pool,
      scope,
      ACTOR,
      "now",
      deps([up(SUBS[0], "a@simap.example")], { onFetch: () => gate }),
    );
    await new Promise((r) => setTimeout(r, 100));
    expect(await runMemberSync(pool, scope, ACTOR, "now", deps([]))).toEqual({
      ok: false,
      kind: "sync_in_progress",
    });
    release();
    expect(ok(await slow).ran).toBe(true);
  });

  it("auto skips when the last success is under 24 h; now skips under 60 s", async () => {
    const { orgId, scope } = newOrg();
    ok(await runMemberSync(pool, scope, ACTOR, "now", deps([up(SUBS[0], "a@simap.example")])));
    expect(ok(await runMemberSync(pool, scope, ACTOR, "now", deps([]))).ran).toBe(false);
    await pool.query(
      "update org_member_sync set last_success_at = now() - interval '2 hours' where org_id = $1",
      [orgId],
    );
    const auto = ok(await runMemberSync(pool, scope, ACTOR, "auto", deps([])));
    expect(auto.ran).toBe(false);
    expect(await nMembers(orgId)).toBe(1);
    expect(
      (await pool.query("select running_until from org_member_sync where org_id = $1", [orgId]))
        .rows[0].running_until,
    ).toBeNull();
    await pool.query(
      "update org_member_sync set last_success_at = now() - interval '25 hours' where org_id = $1",
      [orgId],
    );
    expect(
      ok(await runMemberSync(pool, scope, ACTOR, "auto", deps([up(SUBS[0], "a@simap.example")])))
        .ran,
    ).toBe(true);
  });

  it("two orgs: a sync of A never touches B's members or sync row", async () => {
    const a = newOrg();
    const b = newOrg();
    const bm = await addMember(pool, b.orgId);
    ok(await runMemberSync(pool, a.scope, ACTOR, "now", deps([up(SUBS[0], "a@simap.example")])));
    expect(await nMembers(b.orgId)).toBe(1);
    expect(
      (await pool.query("select left_org_at from members where id = $1", [bm])).rows[0].left_org_at,
    ).toBeNull();
    expect(
      await n("select count(*)::int as n from org_member_sync where org_id = $1", [b.orgId]),
    ).toBe(0);
    expect(await audits(b.orgId, "member.sync")).toBe(0);
  });

  it("running the same sync twice: the second changes nothing and writes only the summary", async () => {
    const { orgId, scope } = newOrg();
    const list = [up(SUBS[0], "a@simap.example", "Aaa"), up(SUBS[1], "b@simap.example")];
    ok(await runMemberSync(pool, scope, ACTOR, "now", deps(list)));
    const before = await n("select count(*)::int as n from audit_log where org_id = $1", [orgId]);
    await pool.query(
      "update org_member_sync set last_success_at = now() - interval '1 hour' where org_id = $1",
      [orgId],
    );
    const r = ok(await runMemberSync(pool, scope, ACTOR, "now", deps(list)));
    expect(r.state.counts).toEqual({ created: 0, updated: 0, left: 0, returned: 0, total: 2 });
    expect(await n("select count(*)::int as n from audit_log where org_id = $1", [orgId])).toBe(
      before + 1,
    );
    expect(await audits(orgId, "member.sync")).toBe(2);
  });
});

describe("member sync tier refresh (db, SIM-093.6)", () => {
  const withRoles = (u: Up, roles?: string[]): Up => (roles ? { ...u, org_roles: roles } : u);
  const stale = (org: string) =>
    pool.query(
      "update org_member_sync set last_success_at = now() - interval '1 hour' where org_id = $1",
      [org],
    );
  const tierOf = async (org: string, sub: string) =>
    (await pool.query("select tier from members where org_id = $1 and sub = $2", [org, sub]))
      .rows[0]?.tier as string | null | undefined;
  const xminOf = async (org: string, sub: string) =>
    (
      await pool.query("select xmin::text as x from members where org_id = $1 and sub = $2", [
        org,
        sub,
      ])
    ).rows[0].x as string;

  it("tier refresh: created rows get the upstream tier; promote and demote existing rows; org_roles absent leaves tier; [] clears it; disabled clears it", async () => {
    const { orgId, scope } = newOrg();
    const [a, b, c, d] = SUBS as [string, string, string, string];
    const e = (s: string) => `${s.slice(-4)}@simap.example`;
    ok(
      await runMemberSync(
        pool,
        scope,
        ACTOR,
        "now",
        deps([
          withRoles(up(a, e(a)), ["simap:manager"]),
          withRoles(up(b, e(b)), ["simap:user"]),
          up(c, e(c)),
          withRoles(up(d, e(d)), ["simap:admin", "simap:user"]),
        ]),
      ),
    );
    expect(await tierOf(orgId, a)).toBe("manager");
    expect(await tierOf(orgId, b)).toBe("user");
    expect(await tierOf(orgId, c)).toBeNull();
    expect(await tierOf(orgId, d)).toBe("admin");

    await stale(orgId);
    ok(
      await runMemberSync(
        pool,
        scope,
        ACTOR,
        "now",
        deps([
          withRoles(up(a, e(a)), ["simap:admin"]), // promote
          withRoles(up(b, e(b)), []), // [] clears
          withRoles(up(c, e(c)), ["simap:manager"]), // null -> manager
          up(d, e(d)), // absent leaves tier
        ]),
      ),
    );
    expect(await tierOf(orgId, a)).toBe("admin");
    expect(await tierOf(orgId, b)).toBeNull();
    expect(await tierOf(orgId, c)).toBe("manager");
    expect(await tierOf(orgId, d)).toBe("admin");

    await stale(orgId);
    ok(
      await runMemberSync(
        pool,
        scope,
        ACTOR,
        "now",
        deps([
          withRoles(up(a, e(a)), ["simap:manager"]), // demote
          withRoles(up(c, null, null, "disabled"), ["simap:manager"]), // disabled clears
          up(d, e(d)),
        ]),
      ),
    );
    expect(await tierOf(orgId, a)).toBe("manager");
    expect(await tierOf(orgId, c)).toBeNull();
  });

  it("tier refresh writes no audit row and leaves counts.updated unchanged; a second identical sync changes no tier (xmin)", async () => {
    const { orgId, scope } = newOrg();
    const a = SUBS[0]!;
    const mail = "ta@simap.example";
    ok(await runMemberSync(pool, scope, ACTOR, "now", deps([up(a, mail)])));
    await stale(orgId);
    const auditsBefore = await audits(orgId, "member.update");
    const r = ok(
      await runMemberSync(
        pool,
        scope,
        ACTOR,
        "now",
        deps([withRoles(up(a, mail), ["simap:manager"])]),
      ),
    );
    expect(await tierOf(orgId, a)).toBe("manager");
    expect(await audits(orgId, "member.update")).toBe(auditsBefore);
    expect(JSON.stringify(r)).not.toMatch(/"updated":[1-9]/);
    const x = await xminOf(orgId, a);
    await stale(orgId);
    ok(
      await runMemberSync(
        pool,
        scope,
        ACTOR,
        "now",
        deps([withRoles(up(a, mail), ["simap:manager"])]),
      ),
    );
    expect(await xminOf(orgId, a)).toBe(x);
  });
});
