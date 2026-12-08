import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { guardAdminTarget } from "./admin-guard";

vi.mock("server-only", () => ({}));

const SUB = "22222222-2222-4222-8222-222222222222";
const scope = { orgId: "o1" } as unknown as OrgScope;
const pool = (rows: { sub: string }[]) => {
  const query = vi.fn(async (text: string) => {
    // The snapshot column must never be read for authorization (D127).
    expect(text).not.toMatch(/tier/);
    return { rows };
  });
  return { query, p: { query } as unknown as Pool };
};
const members = (tier: "admin" | "manager" | null) => ({
  ok: true as const,
  members: [
    { sub: SUB, email: "a@example.com", displayName: "A", status: "active" as const, tier },
  ],
});

describe("guardAdminTarget", () => {
  it("Admin actor: no query and no Identity read", async () => {
    const { p, query } = pool([{ sub: SUB }]);
    const read = vi.fn();
    expect(await guardAdminTarget(p, scope, "admin", "id", { read })).toEqual({ ok: true });
    expect(query).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("Manager: target Admin per Identity -> 409 not_allowed", async () => {
    const { p } = pool([{ sub: SUB }]);
    const r = await guardAdminTarget(p, scope, "manager", "id", {
      read: async () => members("admin"),
    });
    expect(r).toEqual({ ok: false, status: 409, code: "not_allowed" });
  });

  it("Manager: Identity says manager -> allowed (members.tier is ignored)", async () => {
    const { p } = pool([{ sub: SUB }]);
    const r = await guardAdminTarget(p, scope, "manager", "id", {
      read: async () => members("manager"),
    });
    expect(r).toEqual({ ok: true });
  });

  it("Manager: Identity read fails -> 502 identity_unavailable", async () => {
    const { p } = pool([{ sub: SUB }]);
    const r = await guardAdminTarget(p, scope, "manager", "id", {
      read: async () => ({ ok: false, kind: "rate_limited" }),
    });
    expect(r).toEqual({ ok: false, status: 502, code: "identity_unavailable" });
  });

  it("Manager: credential unset -> 409 not_allowed", async () => {
    const { p } = pool([{ sub: SUB }]);
    const r = await guardAdminTarget(p, scope, "manager", "id", { read: async () => "off" });
    expect(r).toEqual({ ok: false, status: 409, code: "not_allowed" });
  });

  it("Manager: unknown target id -> 404 not_found, no Identity read", async () => {
    const { p } = pool([]);
    const read = vi.fn();
    const r = await guardAdminTarget(p, scope, "manager", "id", { read });
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(read).not.toHaveBeenCalled();
  });
});
