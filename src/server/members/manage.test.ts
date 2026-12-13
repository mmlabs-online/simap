import { describe, expect, it } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { deactivateMember, getMember, listMembers, updateMember } from "./manage";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as OrgScope;
const ACTOR = "22222222-2222-4222-8222-222222222222";
const MID = "33333333-3333-4333-8333-333333333333";
const GID = "44444444-4444-4444-8444-444444444444";

type Call = [string, unknown[]];
type Script = (sql: string, values: unknown[]) => unknown[] | Error;

function fakeDb(script: Script) {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    const sql = text.replace(/\s+/g, " ").trim();
    calls.push([sql, values]);
    if (/^(begin|commit|rollback)$/.test(sql)) return { rows: [] };
    const out = script(sql, values);
    if (out instanceof Error) throw out;
    return { rows: out };
  };
  const db = { query, connect: async () => ({ query, release: () => {} }) };
  return { db, calls, sqls: () => calls.map(([s]) => s) };
}

const memberRow = {
  id: MID,
  display_name: "Nguyễn Văn A",
  email: "a@x.vn",
  employee_code: null,
  status: "active",
  sort_key: "nguyễn văn a",
  group_id: null,
  group_name: null,
  group_color: null,
  has_photo: false,
  photo_version: 0,
  seat_count: 0,
  device_count: 0,
  seats: [],
  devices: [],
};
const impactRow = (o: Partial<Record<string, number>> = {}) => ({
  occupied: 0,
  placed: 0,
  demote: 0,
  pending: 0,
  ...o,
});

const deactScript =
  (opts: { sub?: string; status?: string; impact?: Record<string, number>; fail?: RegExp }) =>
  (sql: string): unknown[] | Error => {
    if (opts.fail?.test(sql)) return new Error("boom");
    if (sql.includes("for update") && sql.includes("from members")) {
      return [{ id: MID, sub: opts.sub ?? "other", status: opts.status ?? "active" }];
    }
    if (sql.includes("as occupied")) return [impactRow(opts.impact)];
    if (sql.includes("json_agg")) return [memberRow];
    if (sql.startsWith("select id from members")) return [{ id: "actor-member" }];
    return [];
  };

const idx = (sqls: string[], re: RegExp) => sqls.findIndex((s) => re.test(s));

describe("deactivateMember", () => {
  it("lock order: member, rooms for share, seats for update, then devices / requests / member / audit", async () => {
    const t = fakeDb(deactScript({ impact: { occupied: 1, placed: 1 } }));
    const r = await deactivateMember(t.db, scope, ACTOR, MID, true);
    expect(r.ok).toBe(true);
    const s = t.sqls();
    const order = [
      idx(s, /^select id, sub, status from members .* for update$/),
      idx(s, /^select id from rooms .* order by id for share$/),
      idx(s, /^select s\.id from seats s .* order by s\.id for update$/),
      idx(s, /^update devices set role = 'secondary', updated_at/),
      idx(s, /^update seats set occupant_id = null/),
      idx(s, /^update devices set seat_id = null/),
      idx(s, /^update seat_requests set status = 'cancelled'/),
      idx(s, /^update members set status = 'deactivated'/),
      idx(s, /^insert into audit_log/),
      idx(s, /^commit$/),
    ];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(s.indexOf("rollback")).toBe(-1);
  });

  it("release: reads the occupied seats before clearing them; notifications insert after the audit (NTF-01)", async () => {
    const base = deactScript({ impact: { occupied: 1, placed: 1 } });
    const t = fakeDb((sql) =>
      sql.startsWith("select s.id, s.code, r.code as room_code")
        ? [{ id: "s1", code: "C302-1", room_code: "C302" }]
        : base(sql),
    );
    await deactivateMember(t.db, scope, ACTOR, MID, true);
    const s = t.sqls();
    const read = idx(s, /^select s\.id, s\.code, r\.code as room_code/);
    expect(read).toBeGreaterThan(-1);
    expect(read).toBeLessThan(idx(s, /^update seats set occupant_id = null/));
    expect(idx(s, /^insert into notifications/)).toBeGreaterThan(idx(s, /^insert into audit_log/));
  });

  it("release: one seat.release per released seat, after member.deactivate and before notifications", async () => {
    const base = deactScript({ impact: { occupied: 2, placed: 1 } });
    const t = fakeDb((sql) =>
      sql.startsWith("select s.id, s.code, r.code as room_code")
        ? [
            { id: "s1", code: "C302-1", room_code: "C302", room_id: "r1" },
            { id: "s2", code: "C302-2", room_code: "C302", room_id: "r1" },
          ]
        : base(sql),
    );
    await deactivateMember(t.db, scope, ACTOR, MID, true);
    const audits = t.calls.filter(([q]) => q.startsWith("insert into audit_log"));
    expect(audits.map(([, v]) => v[2])).toEqual([
      "member.deactivate",
      "seat.release",
      "seat.release",
    ]);
    expect(audits.slice(1).map(([, v]) => v[4])).toEqual(["s1", "s2"]);
    expect(JSON.parse(audits[1]![1][5] as string)).toEqual({
      code: "C302-1",
      room: "C302",
      roomId: "r1",
      previousOccupantId: MID,
      reason: "member_deactivated",
    });
    const s = t.sqls();
    const last = s.map((q, i) => (q.startsWith("insert into audit_log") ? i : -1)).pop()!;
    expect(idx(s, /^insert into notifications/)).toBeGreaterThan(last);
    expect(last).toBeLessThan(idx(s, /^commit$/));
  });

  it("every data statement is org scoped (R6)", async () => {
    const t = fakeDb(deactScript({ impact: { occupied: 1 } }));
    await deactivateMember(t.db, scope, ACTOR, MID, true);
    for (const [sql, values] of t.calls.filter(([s]) => !/^(begin|commit|rollback)$/.test(s))) {
      expect(sql).toMatch(/org_id\s*=\s*\$1/);
      expect(values[0]).toBe(scope.orgId);
    }
  });

  it("refusals roll back and write nothing", async () => {
    const cases = [
      [deactScript({ sub: ACTOR }), true, "cannot_deactivate_self"],
      [deactScript({ impact: { occupied: 2 } }), false, "member_not_empty"],
    ] as const;
    for (const [script, release, code] of cases) {
      const t = fakeDb(script);
      const r = await deactivateMember(t.db, scope, ACTOR, MID, release);
      expect(r).toMatchObject({ ok: false, status: 409, code });
      const s = t.sqls();
      expect(s).toContain("rollback");
      expect(s).not.toContain("commit");
      expect(s.some((q) => /^(update|insert)/.test(q))).toBe(false);
    }
  });

  it("member not found -> 404 and rollback", async () => {
    const t = fakeDb(() => []);
    expect(await deactivateMember(t.db, scope, ACTOR, MID, true)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(t.sqls()).toContain("rollback");
  });

  it("already deactivated -> no writes, no audit", async () => {
    const t = fakeDb(deactScript({ status: "deactivated", impact: { occupied: 1 } }));
    const r = await deactivateMember(t.db, scope, ACTOR, MID, false);
    expect(r.ok).toBe(true);
    expect(t.sqls().some((q) => /^(update|insert)/.test(q))).toBe(false);
  });

  it("an error after the seat update rolls back (ROLLBACK issued, no COMMIT)", async () => {
    const t = fakeDb(
      deactScript({ impact: { occupied: 1 }, fail: /^update devices set seat_id = null/ }),
    );
    await expect(deactivateMember(t.db, scope, ACTOR, MID, true)).rejects.toThrow("boom");
    const s = t.sqls();
    expect(idx(s, /^update seats set occupant_id = null/)).toBeGreaterThan(-1);
    expect(s).toContain("rollback");
    expect(s).not.toContain("commit");
  });
});

describe("updateMember", () => {
  const cur = { id: MID, display_name: "Nguyễn Văn A", employee_code: "E1", group_id: null };
  const script =
    (over: Partial<Record<string, unknown>> = {}) =>
    (sql: string): unknown[] | Error => {
      if (sql.includes("for update")) return [{ ...cur, ...over }];
      if (sql.includes("json_agg")) return [memberRow];
      return [];
    };

  it("no-op patch -> no UPDATE, no audit", async () => {
    const t = fakeDb(script());
    const r = await updateMember(t.db, scope, ACTOR, MID, {
      displayName: "Nguyễn Văn A",
      employeeCode: "E1",
    });
    expect(r.ok).toBe(true);
    expect(t.sqls().some((q) => /^(update|insert)/.test(q))).toBe(false);
  });

  it("changed field -> one UPDATE of only that column and one audit row with names only", async () => {
    const t = fakeDb(script());
    await updateMember(t.db, scope, ACTOR, MID, { employeeCode: "E2" });
    const upd = t.calls.find(([s]) => s.startsWith("update members"))!;
    expect(upd[0]).toMatch(/set employee_code = \$3, updated_at/);
    expect(upd[1]).toEqual([scope.orgId, MID, "E2"]);
    const audit = t.calls.find(([s]) => s.startsWith("insert into audit_log"))!;
    expect(audit[1]).toContain(JSON.stringify({ fields: ["employeeCode"] }));
  });

  it("group not in org -> 400 invalid_request, ROLLBACK", async () => {
    const t = fakeDb((sql) => (sql.startsWith("select 1 from groups") ? [] : script()(sql)));
    const r = await updateMember(t.db, scope, ACTOR, MID, { groupId: GID });
    expect(r).toMatchObject({ ok: false, status: 400, code: "invalid_request" });
    expect(t.sqls()).toContain("rollback");
  });

  it("23505 on the employee code -> 409 employee_code_taken", async () => {
    const dup = Object.assign(new Error("dup"), {
      code: "23505",
      constraint: "members_org_employee_code_key",
    });
    const t = fakeDb((sql) => (sql.startsWith("update members") ? dup : script()(sql)));
    const r = await updateMember(t.db, scope, ACTOR, MID, { employeeCode: "E9" });
    expect(r).toMatchObject({ ok: false, status: 409, code: "employee_code_taken" });
    expect(t.sqls()).toContain("rollback");
  });
});

describe("listMembers", () => {
  it("binds q escaped, pages with limit + 1 and returns a cursor", async () => {
    const rows = [memberRow, { ...memberRow, id: GID }];
    const t = fakeDb((sql) => (sql.includes("json_agg") && sql.includes("limit $") ? rows : []));
    const r = await listMembers(t.db, scope, ACTOR, "manager", {
      status: "active",
      limit: 1,
      q: "50%_",
    });
    expect(r.items).toHaveLength(1);
    expect(r.nextCursor).not.toBeNull();
    const [sql, values] = t.calls[0]!;
    expect(sql).toContain("like $3 escape");
    expect(sql).not.toContain("ilike");
    expect(values).toEqual([scope.orgId, "active", "%50\\%\\_%", 2]);
    expect(sql).not.toContain("50%");
  });
  it("folds q: Nguyễn binds %nguyen%", async () => {
    const t = fakeDb(() => []);
    await listMembers(t.db, scope, ACTOR, "manager", { status: "active", limit: 1, q: "Nguyễn" });
    expect(t.calls[0]![1]).toEqual([scope.orgId, "active", "%nguyen%", 2]);
  });
});

describe("device visibility per tier (D69)", () => {
  const WRAP = "case when coalesce(m.sub = $2::uuid, false) then";
  it("listMembers user: sub is $2 and device_count/devices are wrapped; manager/admin unchanged", async () => {
    const u = fakeDb(() => []);
    await listMembers(u.db, scope, ACTOR, "user", { status: "active", limit: 1, q: "a" });
    const [usql, uvalues] = u.calls[0]!;
    expect(uvalues).toEqual([scope.orgId, ACTOR, "active", "%a%", 2]);
    expect(usql.split(WRAP)).toHaveLength(4); // email, device_count, devices (MEM-02)
    expect(usql).toContain("m.sub = $2::uuid, false))");
    expect(usql).toContain("like $4 escape");
    for (const tier of ["manager", "admin"] as const) {
      const t = fakeDb(() => []);
      await listMembers(t.db, scope, ACTOR, tier, { status: "active", limit: 1, q: "a" });
      const [sql, values] = t.calls[0]!;
      expect(values).toEqual([scope.orgId, "active", "%a%", 2]);
      expect(sql).not.toContain("m.sub");
      expect(sql).not.toContain("case when");
    }
  });
  it("getMember user binds the sub as $3; manager binds only the id", async () => {
    const u = fakeDb(() => [memberRow]);
    await getMember(u.db, scope, ACTOR, "user", MID);
    expect(u.calls[0]![1]).toEqual([scope.orgId, MID, ACTOR]);
    expect(u.calls[0]![0]).toContain("case when coalesce(m.sub = $3::uuid, false) then");
    const m = fakeDb(() => [memberRow]);
    await getMember(m.db, scope, ACTOR, "manager", MID);
    expect(m.calls[0]![1]).toEqual([scope.orgId, MID]);
    expect(m.calls[0]![0]).not.toContain("m.sub");
  });
});

describe("photo fields (SIM-046.2)", () => {
  it("memberSelect projects has_photo and photo_version, never the Drive file id column", async () => {
    const t = fakeDb(() => [{ ...memberRow, has_photo: true, photo_version: 3 }]);
    const r = await getMember(t.db, scope, ACTOR, "manager", MID);
    const sql = t.calls[0]![0];
    expect(sql).toContain("photo_drive_file_id is not null as has_photo");
    expect(sql).toContain("m.photo_version");
    expect(sql.replace("photo_drive_file_id is not null as has_photo", "")).not.toContain(
      "photo_drive_file_id",
    );
    expect(r).toMatchObject({ ok: true, value: { hasPhoto: true, photoVersion: 3 } });
    expect(JSON.stringify(r).toLowerCase()).not.toContain("drive");
  });
});
