import { describe, expect, it } from "vitest";
import type { NotificationEvent } from "@/lib/notifications/types";
import type { OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "./write";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as OrgScope;
const ACTOR = "22222222-2222-4222-8222-222222222222";
const M1 = "33333333-3333-4333-8333-333333333333";
const M2 = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-03T03:00:00.000Z");

const ev = (memberId: string, entityId: string): NotificationEvent => ({
  memberId,
  kind: "seat_released",
  entityType: "seat",
  entityId,
  payload: { seat: "A-1", room: "A" },
});

function fakeDb(inserted: string[]) {
  const calls: [string, unknown[]][] = [];
  const db = {
    query: async (text: string, values: unknown[]) => {
      const sql = text.replace(/\s+/g, " ").trim();
      calls.push([sql, values]);
      return { rows: sql.startsWith("insert") ? inserted.map((member_id) => ({ member_id })) : [] };
    },
  };
  return { db, calls };
}

describe("writeNotifications", () => {
  it("empty events: no query", async () => {
    const t = fakeDb([]);
    expect(await writeNotifications(t.db, scope, ACTOR, [], NOW)).toBe(0);
    expect(t.calls).toEqual([]);
  });

  it("one insert with actor sub and now, then bounded retention, then one pg_notify per distinct recipient", async () => {
    const t = fakeDb([M1, M1, M2]);
    const n = await writeNotifications(
      t.db,
      scope,
      ACTOR,
      [ev(M1, M2), ev(M1, ACTOR), ev(M2, M1)],
      NOW,
    );
    expect(n).toBe(3);
    expect(t.calls).toHaveLength(3);
    const [ins, del, sig] = t.calls;
    expect(ins![0]).toMatch(/^insert into notifications/);
    expect(ins![1].slice(0, 3)).toEqual([scope.orgId, ACTOR, NOW.toISOString()]);
    expect(ins![1][3]).toEqual([M1, M1, M2]);
    expect(del![0]).toMatch(
      /^with doomed as materialized \( ?select id from notifications.*limit 200 for update skip locked\) delete from notifications /,
    );
    expect(del![1]).toEqual([scope.orgId, [M1, M2], "2026-11-03T03:00:00.000Z"]);
    expect(sig![0]).toMatch(/pg_notify\(\$2, x\)/);
    expect(sig![1][1]).toBe("simap_member_events");
    expect((sig![1][2] as string[]).map((s) => JSON.parse(s))).toEqual([
      { org: scope.orgId, member: M1, kind: "notification" },
      { org: scope.orgId, member: M2, kind: "notification" },
    ]);
  });

  it("0 inserted rows (own action): no delete, no notify", async () => {
    const t = fakeDb([]);
    expect(await writeNotifications(t.db, scope, ACTOR, [ev(M1, M2)], NOW)).toBe(0);
    expect(t.calls).toHaveLength(1);
  });
});
