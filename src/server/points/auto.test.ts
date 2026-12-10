import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { grantAuto, grantProfileCompleteIfMet } from "./auto";

const scope = { orgId: "org-secret-1" } as unknown as OrgScope;
const MEMBER = "member-secret-1";

type Opts = { on?: boolean; insertErr?: unknown; profile?: boolean };
function fake(o: Opts = {}) {
  const stmts: string[] = [];
  const db = {
    async query(text: string) {
      const t = text.replace(/\s+/g, " ").trim();
      stmts.push(t.split(" ").slice(0, 3).join(" "));
      if (t.includes("from points_settings"))
        return {
          rows: [
            {
              enabled: o.on ?? true,
              checkin_on: false,
              checkin_points: 2,
              checkin_early_on: true,
              checkin_early_points: 5,
              profile_complete_on: true,
              profile_complete_points: 5,
              device_return_on_time_on: true,
              device_return_on_time_points: 5,
              checkin_cutoff_minutes: 540,
            },
          ],
        };
      if (t.includes("from members") && t.includes("named"))
        return { rows: [{ named: o.profile ?? true, photo: true, look: true }] };
      if (t.includes("from members")) return { rows: [{ "?column?": 1 }] };
      if (t.startsWith("insert into points_ledger")) {
        if (o.insertErr) throw o.insertErr;
        return { rows: [{ id: "x" }] };
      }
      return { rows: [] };
    },
  };
  return { db, stmts };
}

afterEach(() => vi.restoreAllMocks());

describe("grantAuto savepoint guard", () => {
  it("success: savepoint, settings, member, insert, release", async () => {
    const { db, stmts } = fake();
    expect(
      await grantAuto(db, scope, { memberId: MEMBER, source: "device_return_on_time", ref: "h" }),
    ).toBe(true);
    expect(stmts[0]).toBe("savepoint points_auto");
    expect(stmts[4]).toBe("release savepoint points_auto");
    expect(stmts.slice(1, 4).map((x) => x.split(" ")[0])).toEqual(["select", "select", "insert"]);
    expect(stmts).toHaveLength(5);
  });

  it("checkin with the rule off (default) returns false and inserts nothing", async () => {
    const { db, stmts } = fake();
    expect(
      await grantAuto(db, scope, { memberId: MEMBER, source: "checkin", ref: "2026-12-09" }),
    ).toBe(false);
    expect(stmts.some((x) => x.startsWith("insert"))).toBe(false);
  });

  it("a skippable error rolls back to the savepoint, resolves false and logs no ids", async () => {
    const { db, stmts } = fake({ insertErr: { code: "23514", constraint: "x" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await grantAuto(db, scope, { memberId: MEMBER, source: "device_return_on_time", ref: "h" }),
    ).toBe(false);
    expect(stmts.slice(-2)).toEqual(["rollback to savepoint", "release savepoint points_auto"]);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    expect(JSON.parse(line)).toEqual({
      event: "points_auto_failed",
      source: "device_return_on_time",
      code: "23514",
      constraint: "x",
    });
    expect(line).not.toContain(MEMBER);
    expect(line).not.toContain("org-secret-1");
  });

  it("other errors are rethrown with no rollback to savepoint", async () => {
    for (const err of [{ code: "08006" }, new Error("boom"), new TypeError("t")]) {
      const { db, stmts } = fake({ insertErr: err });
      await expect(
        grantAuto(db, scope, { memberId: MEMBER, source: "device_return_on_time", ref: "h" }),
      ).rejects.toBe(err);
      expect(stmts.some((s) => s.startsWith("rollback"))).toBe(false);
    }
  });

  it("points off or when() false issue no insert; an incomplete profile reads no settings", async () => {
    const off = fake({ on: false });
    expect(
      await grantAuto(off.db, scope, {
        memberId: MEMBER,
        source: "checkin_early",
        ref: "2026-12-09",
      }),
    ).toBe(false);
    expect(off.stmts.some((s) => s.startsWith("insert"))).toBe(false);
    const w = fake();
    expect(
      await grantAuto(w.db, scope, {
        memberId: MEMBER,
        source: "checkin_early",
        ref: "2026-12-09",
        when: () => false,
      }),
    ).toBe(false);
    expect(w.stmts.some((s) => s.startsWith("insert"))).toBe(false);
    const inc = fake({ profile: false });
    expect(await grantProfileCompleteIfMet(inc.db, scope, MEMBER)).toBe(false);
    expect(inc.stmts.some((s) => s.includes("enabled"))).toBe(false);
  });
});
