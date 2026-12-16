import { describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { getSeatHistory } from "./seat-history";

const scope = { orgId: "o1" } as never as OrgScope;
const ROOM = "3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b";

function fakePool(handler: (text: string) => { rows: any[] } | Error) {
  const seen: string[] = [];
  const client = {
    query: vi.fn(async (text: string) => {
      seen.push(text);
      const r = handler(text);
      if (r instanceof Error) throw r;
      return r;
    }),
    release: vi.fn(),
  };
  return { pool: { connect: async () => client }, seen };
}

const ok = (text: string) => {
  if (text.includes("min(created_at)")) return { rows: [{ first_us: null }] };
  return { rows: [] };
};

describe("getSeatHistory (server)", () => {
  it("statement order: begin, set transaction, set_config, reads, commit", async () => {
    const { pool, seen } = fakePool(ok);
    const r = await getSeatHistory(pool, scope, { range: 30 }, new Date("2026-12-16T05:00:00Z"));
    expect(r.ok).toBe(true);
    expect(seen[0]).toBe("begin");
    expect(seen[1]).toBe("set transaction isolation level repeatable read, read only");
    expect(seen[2]).toContain("set_config('statement_timeout'");
    expect(seen.at(-1)).toBe("commit");
    expect(seen.slice(3, -1)).toHaveLength(4);
    expect(seen.join("\n")).not.toMatch(/presence|::date|at time zone|date_trunc/i);
  });

  it("57014 from a read gives 503 unavailable; other errors rethrow", async () => {
    const t = fakePool((text) =>
      text.includes("from audit_log where")
        ? Object.assign(new Error("timeout"), { code: "57014" })
        : ok(text),
    );
    expect(await getSeatHistory(t.pool, scope, { range: 30 })).toEqual({
      ok: false,
      status: 503,
      code: "unavailable",
    });
    const boom = fakePool((text) => (text.includes("from seats") ? new Error("boom") : ok(text)));
    await expect(getSeatHistory(boom.pool, scope, { range: 30 })).rejects.toThrow("boom");
  });

  it("an unknown room gives 404 and no event query runs", async () => {
    const { pool, seen } = fakePool(ok);
    const r = await getSeatHistory(pool, scope, { range: 30, roomId: ROOM });
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(seen.some((s) => s.includes("audit_log"))).toBe(false);
  });
});
