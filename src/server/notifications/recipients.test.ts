import { describe, expect, it } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { managerRecipientIds } from "./recipients";

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as OrgScope;

describe("managerRecipientIds", () => {
  it("org-scoped, Manager+ snapshot, active, not left, no removal pending, ordered, lock-free", async () => {
    const calls: [string, unknown[]][] = [];
    const db = {
      query: async (text: string, values: unknown[]) => {
        calls.push([text.replace(/\s+/g, " ").trim(), values]);
        return { rows: [{ id: "a" }, { id: "b" }] };
      },
    };
    expect(await managerRecipientIds(db, scope)).toEqual(["a", "b"]);
    const [sql, values] = calls[0]!;
    expect(values).toEqual([scope.orgId]);
    expect(sql).toMatch(/org_id = \$1/);
    expect(sql).toContain("tier in ('manager', 'admin')");
    expect(sql).toContain("status = 'active'");
    expect(sql).toContain("left_org_at is null");
    expect(sql).toContain("removal_requested_at is null");
    expect(sql).toMatch(/order by id$/);
    expect(sql).not.toMatch(/for (share|update)/);
  });
});
