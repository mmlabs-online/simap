import { describe, expect, it, vi } from "vitest";
import type { CrossOrgSource } from "@/lib/points/cross-org";
import { loadCrossOrgTotal } from "./useCrossOrgTotal";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function setup(
  respond: (token: string) => Response | Promise<Response>,
  mint: (id: string) => Promise<string> = async (id) => `tok-${id}`,
) {
  const source: CrossOrgSource = {
    listOrgs: async () => [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ],
    mintForOrg: vi.fn(mint),
  };
  const seen: { path: string; auth: string | null }[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get("Authorization");
    seen.push({ path: String(input), auth });
    return respond(auth!.replace("Bearer ", ""));
  }) as unknown as typeof fetch;
  return { source, seen, fetchFn };
}
const balance = (n: number) => ({
  month: "2026-12",
  spend: 0,
  earnedThisMonth: 0,
  earnedAllTime: n,
});

describe("loadCrossOrgTotal", () => {
  it("calls /api/points/me once per org with that org's token and sums", async () => {
    const amounts: Record<string, number> = { "tok-a": 10, "tok-b": 20, "tok-c": 5 };
    const s = setup((t) => json(200, balance(amounts[t]!)));
    const r = await loadCrossOrgTotal(s.source, s.fetchFn);
    expect(r.total).toBe(35);
    expect(r.orgCount).toBe(3);
    expect(s.seen.map((x) => x.path)).toEqual([
      "/api/points/me",
      "/api/points/me",
      "/api/points/me",
    ]);
    expect(s.seen.map((x) => x.auth).sort()).toEqual([
      "Bearer tok-a",
      "Bearer tok-b",
      "Bearer tok-c",
    ]);
  });

  it("points_off and a failing mint or call are skipped, others still summed", async () => {
    const s = setup(
      (t) => (t === "tok-a" ? json(200, balance(7)) : json(409, { error: { code: "points_off" } })),
      async (id) => {
        if (id === "c") throw { code: "org_access_denied" };
        return `tok-${id}`;
      },
    );
    const r = await loadCrossOrgTotal(s.source, s.fetchFn);
    expect(r.total).toBe(7);
    expect(r.skipped).toEqual([
      { id: "b", name: "B", reason: "points_off" },
      { id: "c", name: "C", reason: "failed" },
    ]);
  });

  it("an org in maintenance is failed, the others count (SHL-08)", async () => {
    const s = setup((t) =>
      t === "tok-b" ? json(403, { error: { code: "org_maintenance" } }) : json(200, balance(4)),
    );
    const r = await loadCrossOrgTotal(s.source, s.fetchFn);
    expect(r.total).toBe(8);
    expect(r.skipped).toEqual([{ id: "b", name: "B", reason: "failed" }]);
    expect(s.seen).toHaveLength(3);
  });

  it("does not retry a 401/403 (no re-mint)", async () => {
    const s = setup(() => json(401, { error: { code: "unauthenticated" } }));
    const r = await loadCrossOrgTotal(s.source, s.fetchFn);
    expect(r.total).toBe(0);
    expect(r.skipped.every((x) => x.reason === "failed")).toBe(true);
    expect(s.source.mintForOrg).toHaveBeenCalledTimes(3);
    expect(s.seen).toHaveLength(3);
  });

  it("makes no mint and no call for an account with fewer than 2 orgs", async () => {
    const s = setup(() => json(200, balance(5)));
    s.source.listOrgs = async () => [{ id: "a", name: "A" }];
    const r = await loadCrossOrgTotal(s.source, s.fetchFn);
    expect(r).toEqual({ total: 0, counted: [], skipped: [], orgCount: 1 });
    expect(s.source.mintForOrg).not.toHaveBeenCalled();
    expect(s.seen).toHaveLength(0);
  });
});
