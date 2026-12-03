import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { Abort, notFound, refuse } from "./tx";

const core = vi.hoisted(() => ({
  assignLocked: vi.fn(),
  deleteLocked: vi.fn(),
  takeBackLocked: vi.fn(),
  writeNotifications: vi.fn(),
}));
vi.mock("./devices", () => ({ assignLocked: core.assignLocked, deleteLocked: core.deleteLocked }));
vi.mock("./handoffs", () => ({ takeBackLocked: core.takeBackLocked }));
vi.mock("@/server/notifications/write", () => ({ writeNotifications: core.writeNotifications }));

import { bulkAssign, bulkDelete, bulkTakeBack } from "./bulk";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as OrgScope;
const ACTOR = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const ME = "44444444-4444-4444-8444-444444444444";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const v = { memberId: MEMBER, note: null, expiresOn: null };

function fakePool(opts: { memberStatus?: string | null; me?: string | null } = {}) {
  const calls: string[] = [];
  const query = async (text: string) => {
    const sql = text.replace(/\s+/g, " ").trim();
    calls.push(sql);
    if (sql.startsWith("select status from members")) {
      return {
        rows: opts.memberStatus === null ? [] : [{ status: opts.memberStatus ?? "active" }],
      };
    }
    if (sql.startsWith("select id from members")) {
      return { rows: opts.me === null ? [] : [{ id: opts.me ?? ME }] };
    }
    return { rows: [] };
  };
  const pool = { query, connect: async () => ({ query, release: () => {} }) };
  return { pool, calls };
}
const pgErr = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  for (const f of Object.values(core)) f.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("bulkAssign", () => {
  it("a refusal from assignLocked becomes a skip with its code; the next device still runs", async () => {
    core.assignLocked.mockImplementation(async (_c, _s, _a, id: string) => {
      if (id === A) throw refuse(409, "device_owned");
      if (id === B) throw new Abort(notFound);
    });
    const { pool } = fakePool();
    const r = await bulkAssign(pool, scope, ACTOR, [A, B, C], v);
    expect(r).toEqual({
      ok: true,
      value: {
        action: "assign",
        requested: 3,
        done: [{ id: C }],
        skipped: [
          { id: A, code: "device_owned" },
          { id: B, code: "not_found" },
        ],
      },
    });
  });

  it("member_not_assignable from a device tx stops the run", async () => {
    core.assignLocked.mockImplementation(async (_c, _s, _a, id: string) => {
      if (id === B) throw refuse(422, "member_not_assignable");
    });
    const { pool } = fakePool();
    const r = await bulkAssign(pool, scope, ACTOR, [A, B, C], v);
    expect(r.ok && r.value.skipped).toEqual([
      { id: B, code: "member_not_assignable" },
      { id: C, code: "member_not_assignable" },
    ]);
    expect(core.assignLocked).toHaveBeenCalledTimes(2);
  });

  it("inactive or unknown target member is refused before any device tx", async () => {
    for (const memberStatus of ["inactive", null]) {
      const { pool, calls } = fakePool({ memberStatus });
      const r = await bulkAssign(pool, scope, ACTOR, [A], v);
      expect(r).toEqual({ ok: false, status: 422, code: "member_not_assignable" });
      expect(calls).not.toContain("begin");
    }
    expect(core.assignLocked).not.toHaveBeenCalled();
  });

  it("notifies once with the first done id and the count; not when nothing was done", async () => {
    core.assignLocked.mockImplementation(async (_c, _s, _a, id: string) => {
      if (id === A) throw refuse(409, "device_owned");
    });
    const { pool } = fakePool();
    await bulkAssign(pool, scope, ACTOR, [A, B, C], v);
    expect(core.writeNotifications).toHaveBeenCalledTimes(1);
    expect(core.writeNotifications.mock.calls[0]![3]).toEqual([
      {
        memberId: MEMBER,
        kind: "device_import_assigned",
        entityType: "device",
        entityId: B,
        payload: { count: 2 },
      },
    ]);
    core.writeNotifications.mockClear();
    core.assignLocked.mockImplementation(async () => {
      throw refuse(409, "device_owned");
    });
    await bulkAssign(pool, scope, ACTOR, [A], v);
    expect(core.writeNotifications).not.toHaveBeenCalled();
  });

  it("a notification failure is logged and the report is still returned", async () => {
    core.writeNotifications.mockRejectedValue(new Error("boom"));
    const { pool } = fakePool();
    const r = await bulkAssign(pool, scope, ACTOR, [A], v);
    expect(r.ok && r.value.done).toEqual([{ id: A }]);
    expect(console.error).toHaveBeenCalledWith(
      JSON.stringify({ event: "device_bulk_notify_failed" }),
    );
  });

  it("lock timeout skips busy and continues; statement timeout stops with busy", async () => {
    core.assignLocked.mockImplementation(async (_c, _s, _a, id: string) => {
      if (id === A) throw pgErr("55P03");
      if (id === B) throw pgErr("57014");
    });
    const { pool } = fakePool();
    const r = await bulkAssign(pool, scope, ACTOR, [A, B, C], v);
    expect(r.ok && r.value.skipped).toEqual([
      { id: A, code: "busy" },
      { id: B, code: "busy" },
      { id: C, code: "busy" },
    ]);
    expect(core.assignLocked).toHaveBeenCalledTimes(2);
  });

  it("any other error propagates", async () => {
    core.assignLocked.mockRejectedValue(new Error("db down"));
    const { pool } = fakePool();
    await expect(bulkAssign(pool, scope, ACTOR, [A], v)).rejects.toThrow("db down");
  });

  it("each device tx sets statement_timeout and lock_timeout first", async () => {
    const { pool, calls } = fakePool();
    await bulkAssign(pool, scope, ACTOR, [A], v);
    const i = calls.indexOf("begin");
    expect(calls[i + 1]).toMatch(
      /^select set_config\('statement_timeout'.*set_config\('lock_timeout'/,
    );
  });
});

describe("bulkTakeBack", () => {
  it("an actor without a member row is not_allowed before any device tx", async () => {
    const { pool, calls } = fakePool({ me: null });
    const r = await bulkTakeBack(pool, scope, ACTOR, [A]);
    expect(r).toEqual({ ok: false, status: 422, code: "not_allowed" });
    expect(calls).not.toContain("begin");
  });

  it("placement_changed is retried once, then skipped", async () => {
    let n = 0;
    core.takeBackLocked.mockImplementation(async (_c, _s, _a, id: string) => {
      if (id === A && ++n === 1) throw refuse(409, "placement_changed");
      if (id === B) throw refuse(409, "placement_changed");
    });
    const { pool } = fakePool();
    const r = await bulkTakeBack(pool, scope, ACTOR, [A, B]);
    expect(r.ok && r.value).toMatchObject({
      action: "take_back",
      done: [{ id: A }],
      skipped: [{ id: B, code: "placement_changed" }],
    });
    expect(core.takeBackLocked).toHaveBeenCalledTimes(4);
    expect(core.takeBackLocked.mock.calls[0]!.slice(1)).toEqual([scope, ACTOR, A, ME]);
    expect(core.writeNotifications).not.toHaveBeenCalled();
  });
});

describe("bulkDelete", () => {
  it("runs the delete core as admin per device", async () => {
    core.deleteLocked.mockImplementation(async (_c, _s, _a, _t, id: string) => {
      if (id === B) throw refuse(409, "device_placed");
    });
    const { pool } = fakePool();
    const r = await bulkDelete(pool, scope, ACTOR, [A, B]);
    expect(r.ok && r.value).toMatchObject({
      action: "delete",
      done: [{ id: A }],
      skipped: [{ id: B, code: "device_placed" }],
    });
    expect(core.deleteLocked.mock.calls[0]!.slice(1)).toEqual([scope, ACTOR, "admin", A]);
  });
});
