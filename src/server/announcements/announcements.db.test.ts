import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateAnnouncementPublish } from "@/lib/validate/announcement";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import {
  closeAnnouncement,
  listAnnouncementHistory,
  publishAnnouncement,
  readCurrentAnnouncement,
  withdrawAnnouncement,
} from "./announcements";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const input = (
  o: { requestId?: string; title?: string; versionLabel?: string | null; body?: string } = {},
) => {
  const r = validateAnnouncementPublish({
    requestId: o.requestId ?? randomUUID(),
    title: o.title ?? "Release",
    versionLabel: o.versionLabel ?? null,
    body: o.body ?? "What is new",
  });
  if (!r.ok) throw new Error("bad test input");
  return r.value;
};
const count = async (table: string, orgId: string) =>
  (await pool.query(`select count(*)::int as n from ${table} where org_id = $1`, [orgId])).rows[0]
    .n;
const audits = async (orgId: string, action: string) =>
  (
    await pool.query(
      "select action, entity, entity_id, meta, actor_sub from audit_log where org_id = $1 and action = $2",
      [orgId, action],
    )
  ).rows;
const publish = async (scope: ReturnType<typeof newOrg>["scope"], sub: string, o = {}) => {
  const r = await publishAnnouncement(pool, scope, { sub }, input(o));
  if (!r.ok) throw new Error("publish refused");
  return r.announcement;
};
const rawInsert = (
  orgId: string,
  o: { title?: string; label?: string | null; body?: string; req?: string } = {},
) =>
  pool.query(
    `insert into announcements (org_id, request_id, title, version_label, body, published_by)
     values ($1, $2, $3, $4, $5, $6)`,
    [orgId, o.req ?? randomUUID(), o.title ?? "T", o.label ?? null, o.body ?? "B", randomUUID()],
  );
const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return `${x.code}/${x.constraint ?? ""}`;
  }
  return "accepted";
};

describe("announcement constraints (db)", () => {
  it("DB checks refuse empty, over-long and untrimmed values (23514, named)", async () => {
    const { orgId } = newOrg();
    const t = "23514/announcements_title_check";
    expect(await refusal(rawInsert(orgId, { title: "" }))).toBe(t);
    expect(await refusal(rawInsert(orgId, { title: "x".repeat(81) }))).toBe(t);
    expect(await refusal(rawInsert(orgId, { title: " x" }))).toBe(t);
    const l = "23514/announcements_version_label_check";
    expect(await refusal(rawInsert(orgId, { label: "x".repeat(21) }))).toBe(l);
    const b = "23514/announcements_body_check";
    expect(await refusal(rawInsert(orgId, { body: "" }))).toBe(b);
    expect(await refusal(rawInsert(orgId, { body: "x".repeat(2001) }))).toBe(b);
    expect(
      await refusal(
        pool.query(
          `insert into announcements (org_id, request_id, title, body, published_by, withdrawn_by)
           values ($1, $2, 't', 'b', $3, $3)`,
          [orgId, randomUUID(), randomUUID()],
        ),
      ),
    ).toBe("23514/announcements_withdrawn_check");
  });

  it("duplicate (org, request_id) refused 23505; same request id in another org allowed", async () => {
    const a = newOrg();
    const b = newOrg();
    const req = randomUUID();
    await rawInsert(a.orgId, { req });
    expect(await refusal(rawInsert(a.orgId, { req }))).toBe("23505/announcements_org_request_key");
    expect(await refusal(rawInsert(b.orgId, { req }))).toBe("accepted");
  });

  it("append-only: delete, truncate, title update and a second withdraw update refused (55000)", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const first = await publish(scope, sub);
    const w = "55000/announcements_append_only";
    expect(await refusal(pool.query("delete from announcements where id = $1", [first.id]))).toBe(
      w,
    );
    expect(await refusal(pool.query("truncate announcements, announcement_dismissals"))).toBe(w);
    expect(
      await refusal(pool.query("update announcements set title = 'x' where id = $1", [first.id])),
    ).toBe(w);
    await withdrawAnnouncement(pool, scope, { sub }, first.id);
    expect(
      await refusal(
        pool.query("update announcements set withdrawn_at = now() where id = $1", [first.id]),
      ),
    ).toBe(w);
    expect(await count("announcements", orgId)).toBe(1);
  });

  it("dismissal for another org's announcement refused (23503); duplicate refused (23505)", async () => {
    const a = newOrg();
    const b = newOrg();
    const ann = await publish(a.scope, randomUUID());
    const ins = (org: string, sub: string) =>
      pool.query(
        "insert into announcement_dismissals (org_id, announcement_id, sub) values ($1, $2, $3)",
        [org, ann.id, sub],
      );
    expect(await refusal(ins(b.orgId, randomUUID()))).toBe(
      "23503/announcement_dismissals_announcement_fkey",
    );
    const sub = randomUUID();
    await ins(a.orgId, sub);
    expect(await refusal(ins(a.orgId, sub))).toBe("23505/announcement_dismissals_pkey");
  });
});

describe("publish (db)", () => {
  it("stores the validator output (trimmed, NFC, LF), returns 201, published_by = sub", async () => {
    const { scope } = newOrg();
    const sub = randomUUID();
    const r = await publishAnnouncement(
      pool,
      scope,
      { sub },
      input({ title: "  Nguye\u0302\u0303n  ", versionLabel: " v2 ", body: "a\r\nb " }),
    );
    expect(r.ok && r.status).toBe(201);
    const a = r.ok ? r.announcement : null;
    expect(a).toMatchObject({
      title: "Nguy\u1ec5n",
      versionLabel: "v2",
      body: "a\nb",
      publishedBy: { sub, displayName: null },
      withdrawnAt: null,
      current: true,
      closedCount: 0,
    });
    expect(a?.publishedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
  });

  it("replay by the same sub -> 200 with the first row, one row, one audit row; different content ignored", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const requestId = randomUUID();
    const first = await publishAnnouncement(
      pool,
      scope,
      { sub },
      input({ requestId, title: "One" }),
    );
    const again = await publishAnnouncement(
      pool,
      scope,
      { sub },
      input({ requestId, title: "Two" }),
    );
    expect(first.ok && first.status).toBe(201);
    expect(again.ok && again.status).toBe(200);
    expect(again.ok && again.announcement.title).toBe("One");
    expect(again.ok && first.ok && again.announcement.id === first.announcement.id).toBe(true);
    expect(await count("announcements", orgId)).toBe(1);
    expect(await audits(orgId, "announcement.publish")).toHaveLength(1);
  });

  it("replay by another sub -> 409 not_allowed, nothing written", async () => {
    const { orgId, scope } = newOrg();
    const requestId = randomUUID();
    await publish(scope, randomUUID(), { requestId });
    const r = await publishAnnouncement(pool, scope, { sub: randomUUID() }, input({ requestId }));
    expect(r).toEqual({ ok: false, status: 409, code: "not_allowed" });
    expect(await count("announcements", orgId)).toBe(1);
    expect(await audits(orgId, "announcement.publish")).toHaveLength(1);
  });

  it("concurrent publishes with one request id -> one row, one audit row", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const i = input();
    const rs = await Promise.all(
      [1, 2, 3, 4].map(() => publishAnnouncement(pool, scope, { sub }, i)),
    );
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(rs.filter((r) => r.ok && r.status === 201)).toHaveLength(1);
    expect(await count("announcements", orgId)).toBe(1);
    expect(await audits(orgId, "announcement.publish")).toHaveLength(1);
  });

  it("same request id in another org -> its own row", async () => {
    const a = newOrg();
    const b = newOrg();
    const requestId = randomUUID();
    const x = await publish(a.scope, randomUUID(), { requestId });
    const y = await publish(b.scope, randomUUID(), { requestId });
    expect(x.id).not.toBe(y.id);
  });

  it("two publishes in sequence: current is the second; history order is second, first", async () => {
    const { scope } = newOrg();
    const sub = randomUUID();
    const a = await publish(scope, sub, { title: "A" });
    const b = await publish(scope, sub, { title: "B" });
    expect((await readCurrentAnnouncement(pool, scope, sub))?.id).toBe(b.id);
    const h = await listAnnouncementHistory(pool, scope, { limit: 20 });
    expect(h.items.map((x) => [x.id, x.current])).toEqual([
      [b.id, true],
      [a.id, false],
    ]);
    expect(h.nextCursor).toBeNull();
  });
});

describe("withdraw (db)", () => {
  it("publish A, B, withdraw B -> current null (A does not return)", async () => {
    const { scope } = newOrg();
    const sub = randomUUID();
    await publish(scope, sub, { title: "A" });
    const b = await publish(scope, sub, { title: "B" });
    const r = await withdrawAnnouncement(pool, scope, { sub }, b.id);
    expect(r.ok && r.announcement.withdrawnAt).not.toBeNull();
    expect(r.ok && r.announcement.current).toBe(false);
    expect(await readCurrentAnnouncement(pool, scope, sub)).toBeNull();
  });

  it("second withdraw -> 200, still one withdraw audit row", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const a = await publish(scope, sub);
    const r1 = await withdrawAnnouncement(pool, scope, { sub }, a.id);
    const r2 = await withdrawAnnouncement(pool, scope, { sub: randomUUID() }, a.id);
    expect(r1.ok && r2.ok).toBe(true);
    expect(await audits(orgId, "announcement.withdraw")).toHaveLength(1);
  });

  it("withdraw a replaced, not withdrawn one -> 409 not_current, row unchanged, no audit", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const a = await publish(scope, sub, { title: "A" });
    await publish(scope, sub, { title: "B" });
    const r = await withdrawAnnouncement(pool, scope, { sub }, a.id);
    expect(r).toEqual({ ok: false, status: 409, code: "not_current" });
    const row = await pool.query("select withdrawn_at from announcements where id = $1", [a.id]);
    expect(row.rows[0].withdrawn_at).toBeNull();
    expect(await audits(orgId, "announcement.withdraw")).toHaveLength(0);
  });

  it("withdraw an already withdrawn one that was later replaced -> 200, no audit", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const a = await publish(scope, sub, { title: "A" });
    await withdrawAnnouncement(pool, scope, { sub }, a.id);
    await publish(scope, sub, { title: "B" });
    const r = await withdrawAnnouncement(pool, scope, { sub }, a.id);
    expect(r.ok).toBe(true);
    expect(await audits(orgId, "announcement.withdraw")).toHaveLength(1);
  });
});

describe("close (db)", () => {
  it("close twice -> one dismissal row; closed = true for that sub, false for another", async () => {
    const { orgId, scope } = newOrg();
    const me = randomUUID();
    const other = randomUUID();
    const a = await publish(scope, randomUUID());
    expect(await closeAnnouncement(pool, scope, me, a.id)).toEqual({ ok: true });
    expect(await closeAnnouncement(pool, scope, me, a.id)).toEqual({ ok: true });
    expect(await count("announcement_dismissals", orgId)).toBe(1);
    expect((await readCurrentAnnouncement(pool, scope, me))?.closed).toBe(true);
    expect((await readCurrentAnnouncement(pool, scope, other))?.closed).toBe(false);
  });

  it("after close, a new publish -> current is the new one with closed = false", async () => {
    const { scope } = newOrg();
    const me = randomUUID();
    const a = await publish(scope, randomUUID());
    await closeAnnouncement(pool, scope, me, a.id);
    const b = await publish(scope, randomUUID());
    const cur = await readCurrentAnnouncement(pool, scope, me);
    expect(cur).toMatchObject({ id: b.id, closed: false });
  });

  it("close of a replaced or withdrawn one -> ok, current unchanged", async () => {
    const { scope } = newOrg();
    const sub = randomUUID();
    const me = randomUUID();
    const a = await publish(scope, sub, { title: "A" });
    const b = await publish(scope, sub, { title: "B" });
    expect(await closeAnnouncement(pool, scope, me, a.id)).toEqual({ ok: true });
    expect(await readCurrentAnnouncement(pool, scope, me)).toMatchObject({
      id: b.id,
      closed: false,
    });
    await withdrawAnnouncement(pool, scope, { sub }, b.id);
    expect(await closeAnnouncement(pool, scope, me, b.id)).toEqual({ ok: true });
    expect(await readCurrentAnnouncement(pool, scope, me)).toBeNull();
  });

  it("close by a sub with no member row (D86) works; current read for it works", async () => {
    const { orgId, scope } = newOrg();
    await addMember(pool, orgId);
    const grant = randomUUID();
    const a = await publish(scope, grant);
    expect(await closeAnnouncement(pool, scope, grant, a.id)).toEqual({ ok: true });
    expect((await readCurrentAnnouncement(pool, scope, grant))?.closed).toBe(true);
  });
});

describe("R6 and audit and history (db)", () => {
  it("withdraw and close of another org's id -> 404 not_found, nothing written; random uuid -> 404", async () => {
    const a = newOrg();
    const b = newOrg();
    const ann = await publish(a.scope, randomUUID());
    const nf = { ok: false, status: 404, code: "not_found" };
    expect(await withdrawAnnouncement(pool, b.scope, { sub: randomUUID() }, ann.id)).toEqual(nf);
    expect(await closeAnnouncement(pool, b.scope, randomUUID(), ann.id)).toEqual(nf);
    expect(await withdrawAnnouncement(pool, a.scope, { sub: randomUUID() }, randomUUID())).toEqual(
      nf,
    );
    expect(await closeAnnouncement(pool, a.scope, randomUUID(), randomUUID())).toEqual(nf);
    expect(await count("announcement_dismissals", a.orgId)).toBe(0);
    expect(await count("announcement_dismissals", b.orgId)).toBe(0);
    expect(await audits(a.orgId, "announcement.withdraw")).toHaveLength(0);
    expect(await count("announcements", a.orgId)).toBe(1);
  });

  it("history and current never show another org's rows or counts", async () => {
    const a = newOrg();
    const b = newOrg();
    const subA = randomUUID();
    const annA = await publish(a.scope, subA);
    const annB = await publish(b.scope, randomUUID());
    await closeAnnouncement(pool, a.scope, randomUUID(), annA.id);
    await closeAnnouncement(pool, b.scope, randomUUID(), annB.id);
    await closeAnnouncement(pool, b.scope, randomUUID(), annB.id);
    const h = await listAnnouncementHistory(pool, a.scope, { limit: 20 });
    expect(h.items.map((x) => [x.id, x.closedCount])).toEqual([[annA.id, 1]]);
    expect((await readCurrentAnnouncement(pool, a.scope, subA))?.id).toBe(annA.id);
    const empty = newOrg();
    expect(await readCurrentAnnouncement(pool, empty.scope, subA)).toBeNull();
    expect((await listAnnouncementHistory(pool, empty.scope, { limit: 20 })).items).toEqual([]);
  });

  it("publish and withdraw write exactly one audit row each: action, entity, entity_id, meta {id}", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const a = await publish(scope, sub, { title: "Secret title", body: "Secret body" });
    await withdrawAnnouncement(pool, scope, { sub }, a.id);
    for (const action of ["announcement.publish", "announcement.withdraw"]) {
      const rows = await audits(orgId, action);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        entity: "announcement",
        entity_id: a.id,
        meta: { id: a.id },
        actor_sub: sub,
      });
      expect(Object.keys(rows[0].meta)).toEqual(["id"]);
    }
  });

  it("history: closedCount, current only on the live latest, sender name from members or null", async () => {
    const { orgId, scope } = newOrg();
    const member = (
      await pool.query("select sub from members where id = $1", [await addMember(pool, orgId)])
    ).rows[0].sub as string;
    const a = await publish(scope, member, { title: "A" });
    const b = await publish(scope, randomUUID(), { title: "B" });
    await closeAnnouncement(pool, scope, randomUUID(), a.id);
    await closeAnnouncement(pool, scope, randomUUID(), a.id);
    let h = await listAnnouncementHistory(pool, scope, { limit: 20 });
    expect(
      h.items.map((x) => [x.title, x.current, x.closedCount, x.publishedBy.displayName]),
    ).toEqual([
      ["B", true, 0, null],
      ["A", false, 2, "Test Member"],
    ]);
    await withdrawAnnouncement(pool, scope, { sub: randomUUID() }, b.id);
    h = await listAnnouncementHistory(pool, scope, { limit: 20 });
    expect(h.items.map((x) => x.current)).toEqual([false, false]);
    expect(h.items[0]?.withdrawnAt).not.toBeNull();
  });

  it("history: keyset pages of 2 over 5 rows with equal published_at are complete and disjoint", async () => {
    const { orgId, scope } = newOrg();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await pool.query(
        `insert into announcements (org_id, request_id, title, body, published_by, published_at)
         values ($1, $2, $3, 'b', $4, '2026-12-09T10:00:00.000001Z') returning id`,
        [orgId, randomUUID(), `T${i}`, randomUUID()],
      );
      ids.push(r.rows[0].id);
    }
    const seen: string[] = [];
    let cursor: { at: string; id: string } | undefined;
    const { decodeCursor } = await import("@/lib/audit/cursor");
    for (let guard = 0; guard < 5; guard++) {
      const page = await listAnnouncementHistory(pool, scope, { limit: 2, cursor });
      seen.push(...page.items.map((x) => x.id));
      if (page.nextCursor === null) break;
      cursor = decodeCursor(page.nextCursor) ?? undefined;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect([...seen]).toEqual([...ids].sort().reverse());
  });
});
