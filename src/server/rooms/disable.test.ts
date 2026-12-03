import { describe, expect, it } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { disableRoom, enableRoom, getDisableImpact } from "./disable";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as OrgScope;
const ACTOR = "22222222-2222-4222-8222-222222222222";
const RID = "33333333-3333-4333-8333-333333333333";
const MEMBER = "44444444-4444-4444-8444-444444444444";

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
  const sqls = () => calls.map(([s]) => s);
  return { db, calls, sqls };
}

const roomRow = {
  id: RID,
  code: "C302",
  name: "n",
  description: null,
  floor: null,
  seat_count: 0,
  occupied_count: 0,
  disabled: true,
};

const impactRow = { occupied: 1, members: 1, devices: 2, pending: 3, check_ins: 4 };

function script(opts: { disabledAt?: string | null; missing?: boolean } = {}): Script {
  return (sql) => {
    if (sql.startsWith("select id from members")) return [{ id: MEMBER }];
    if (sql.startsWith("select id, code, disabled_at from rooms"))
      return opts.missing ? [] : [{ id: RID, code: "C302", disabled_at: opts.disabledAt ?? null }];
    if (sql.startsWith("select id, code, occupant_id from seats"))
      return [
        { id: "s1", code: "C302-1", occupant_id: MEMBER },
        { id: "s2", code: "C302-2", occupant_id: null },
      ];
    if (sql.includes("as check_ins")) return [impactRow];
    if (sql.startsWith("update devices")) return [{ id: "d1" }, { id: "d2" }];
    if (sql.startsWith("update seat_requests")) return [{ id: "q1", code: "C302-2" }];
    if (sql.startsWith("with d as")) return [{ n: 5 }];
    if (sql.includes("as seat_count")) return [roomRow];
    return [];
  };
}

describe("disableRoom", () => {
  it("runs the statements in the documented order and writes the audit meta", async () => {
    const t = fakeDb(script());
    const r = await disableRoom(t.db, scope, ACTOR, RID);
    expect(r.ok).toBe(true);
    const at = (needle: string) => t.sqls().findIndex((s) => s.includes(needle));
    const order = [
      "select id from members",
      "select id, code, disabled_at from rooms",
      "select id, code, occupant_id from seats",
      "as check_ins",
      "update devices",
      "update presence",
      "update seats set occupant_id = null",
      "update seat_requests",
      "delete from chat_read",
      "delete from chat_message",
      "update rooms set disabled_at",
    ].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(t.sqls()[at("select id from members")]).toContain("for key share");
    expect(t.sqls()[at("select id, code, disabled_at")]).toContain("for update");
    const audits = t.calls.filter(([s]) => s.startsWith("insert into audit_log"));
    const actions = audits.map(([, v]) => v[2]);
    expect(actions).toEqual(["seat.unassign", "request.reject", "room.disable"]);
    const meta = JSON.parse(String(audits[2]![1][5]));
    expect(meta).toEqual({
      code: "C302",
      pairs: [{ seat: "C302-1", memberId: MEMBER }],
      devices: 2,
      requests: 1,
      checkIns: 4,
      chatMessages: 5,
    });
    const kinds = t.calls.filter(([s]) => s.includes("pg_notify")).map(([, v]) => String(v[2]));
    expect(kinds.some((k) => k.includes("presence"))).toBe(true);
    expect(kinds.some((k) => k.includes("chat"))).toBe(true);
  });

  it("the notifications insert runs after the last audit row, before the signals (NTF-01)", async () => {
    const t = fakeDb(script());
    await disableRoom(t.db, scope, ACTOR, RID);
    const s = t.sqls();
    const ntf = s.findIndex((q) => q.startsWith("insert into notifications"));
    const lastAudit = s.map((q) => q.startsWith("insert into audit_log")).lastIndexOf(true);
    expect(ntf).toBeGreaterThan(lastAudit);
    expect(ntf).toBeLessThan(s.findIndex((q) => q.includes("pg_notify")));
  });

  it("already disabled: only the lock statements run, no notify, no audit", async () => {
    const t = fakeDb(script({ disabledAt: "2026-12-01T00:00:00Z" }));
    const r = await disableRoom(t.db, scope, ACTOR, RID);
    expect(r.ok).toBe(true);
    expect(t.sqls().some((s) => s.startsWith("update") || s.startsWith("delete"))).toBe(false);
    expect(t.sqls().some((s) => s.includes("pg_notify") || s.includes("audit_log"))).toBe(false);
  });

  it("unknown room -> 404 and nothing written", async () => {
    const t = fakeDb(script({ missing: true }));
    const r = await disableRoom(t.db, scope, ACTOR, RID);
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(t.sqls().some((s) => s.startsWith("update") || s.startsWith("insert"))).toBe(false);
  });

  it("every statement filters org_id = $1 and binds the scope org first", async () => {
    const t = fakeDb(script());
    await disableRoom(t.db, scope, ACTOR, RID);
    for (const [sql, values] of t.calls) {
      if (/^(begin|commit|rollback)$/.test(sql)) continue;
      expect(sql).toMatch(/org_id\s*=\s*\$1\b/);
      expect(values[0]).toBe(scope.orgId);
    }
  });
});

describe("enableRoom", () => {
  it("enabled room: no write, no audit, no notify", async () => {
    const t = fakeDb(script());
    expect((await enableRoom(t.db, scope, ACTOR, RID)).ok).toBe(true);
    expect(t.sqls().some((s) => s.startsWith("update") || s.includes("audit_log"))).toBe(false);
    expect(t.sqls().some((s) => s.includes("pg_notify"))).toBe(false);
  });

  it("disabled room: clears both columns, audits room.enable, notifies presence", async () => {
    const t = fakeDb(script({ disabledAt: "2026-12-01T00:00:00Z" }));
    expect((await enableRoom(t.db, scope, ACTOR, RID)).ok).toBe(true);
    expect(t.sqls().some((s) => s.includes("disabled_at = null, disabled_by = null"))).toBe(true);
    const audit = t.calls.find(([s]) => s.startsWith("insert into audit_log"));
    expect(audit?.[1][2]).toBe("room.enable");
    expect(t.sqls().filter((s) => s.includes("pg_notify"))).toHaveLength(1);
  });

  it("unknown room -> 404", async () => {
    const t = fakeDb(script({ missing: true }));
    expect(await enableRoom(t.db, scope, ACTOR, RID)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});

describe("getDisableImpact", () => {
  it("maps the five counts", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id from rooms")) return [{ id: RID }];
      if (sql.includes("as check_ins")) return [impactRow];
      return [];
    });
    expect(await getDisableImpact(t.db, scope, RID)).toEqual({
      ok: true,
      value: {
        occupiedSeats: 1,
        members: 1,
        placedDevices: 2,
        pendingRequests: 3,
        activeCheckIns: 4,
      },
    });
  });
  it("unknown room -> 404", async () => {
    const t = fakeDb(() => []);
    expect(await getDisableImpact(t.db, scope, RID)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});
