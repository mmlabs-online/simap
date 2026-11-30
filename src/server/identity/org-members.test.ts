import { describe, expect, it, vi } from "vitest";
import { readAllOrgMembers, type LogEntry } from "./org-members";

const CANARY = `mmak_0123456789abcdef_${"Z".repeat(43)}`;
const ORG = "00000000-0000-4000-8000-0000000000a1";
const ISS = "https://api.mmlabs.online";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const items = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    user_id: uid(from + i + 1000),
    email: `u${from + i}@example.com`,
    display_name: null,
    status: "active",
  }));
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function setup(responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const logs: LogEntry[] = [];
  let i = 0;
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses[i++] ?? json({ items: [] });
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  const run = (orgId = ORG) =>
    readAllOrgMembers({
      issuer: ISS,
      credential: CANARY,
      orgId,
      fetchFn,
      log: (e) => logs.push(e),
    });
  return { calls, logs, run };
}

describe("readAllOrgMembers", () => {
  it("builds the URL, Bearer header, redirect error, no-store", async () => {
    const s = setup([json({ items: [] })]);
    await s.run();
    expect(s.calls[0].url).toBe(`${ISS}/api/v1/apps/simap/orgs/${ORG}/members?limit=100&offset=0`);
    expect(s.calls[0].init).toMatchObject({
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: `Bearer ${CANARY}`, Accept: "application/json" },
    });
  });

  it("pages until a short page (100, 100, 37)", async () => {
    const s = setup([
      json({ items: items(0, 100) }),
      json({ items: items(100, 100) }),
      json({ items: items(200, 37) }),
    ]);
    const r = await s.run();
    expect(r.ok && r.members.length).toBe(237);
    expect(s.calls.map((c) => c.url.split("offset=")[1])).toEqual(["0", "100", "200"]);
  });

  it("exact multiple (100, 0) ends", async () => {
    const s = setup([json({ items: items(0, 100) }), json({ items: [] })]);
    const r = await s.run();
    expect(r.ok && r.members.length).toBe(100);
    expect(s.calls).toHaveLength(2);
  });

  it("page cap: the 51st page is never fetched", async () => {
    const s = setup(Array.from({ length: 60 }, (_, p) => json({ items: items(p * 100, 100) })));
    expect(await s.run()).toEqual({ ok: false, kind: "identity_unavailable" });
    expect(s.calls).toHaveLength(50);
  });

  it("duplicate user_id across pages -> identity_unavailable", async () => {
    const s = setup([json({ items: items(0, 100) }), json({ items: items(99, 2) })]);
    expect(await s.run()).toEqual({ ok: false, kind: "identity_unavailable" });
  });

  it("failure on page 2 returns no members", async () => {
    const s = setup([json({ items: items(0, 100) }), json({ error: { code: "x" } }, 500)]);
    expect(await s.run()).toEqual({ ok: false, kind: "identity_unavailable" });
  });

  it("401 / 403 / 422 / 500 / timeout / network / invalid JSON / bad shape -> identity_unavailable", async () => {
    const cases: (Response | Error)[] = [
      json({ error: { code: "invalid_token" } }, 401),
      json({ error: { code: "app_credential_mismatch" } }, 403),
      json({ error: { code: "app_credential_scope" } }, 403),
      json({ error: { code: "app_disabled" } }, 403),
      json({ error: { code: "org_not_supported" } }, 422),
      json({}, 500),
      new DOMException("timeout", "TimeoutError"),
      new TypeError("fetch failed"),
      new Response("<html>", { status: 200 }),
      json({ items: [{ user_id: "x" }] }),
      json({ items: items(0, 101) }),
    ];
    for (const c of cases) {
      expect(await setup([c]).run()).toEqual({ ok: false, kind: "identity_unavailable" });
    }
  });

  it("404 org_access_denied -> identity_org_unavailable; other 404 -> identity_unavailable", async () => {
    expect(await setup([json({ error: { code: "org_access_denied" } }, 404)]).run()).toEqual({
      ok: false,
      kind: "identity_org_unavailable",
    });
    expect(await setup([json({ error: { code: "not_found" } }, 404)]).run()).toEqual({
      ok: false,
      kind: "identity_unavailable",
    });
  });

  it("429 maps Retry-After, clamped 1-300, default 60", async () => {
    const retry = async (h?: string) =>
      setup([json({}, 429, h === undefined ? {} : { "Retry-After": h })]).run();
    expect(await retry("30")).toEqual({ ok: false, kind: "rate_limited", retryAfterS: 30 });
    expect(await retry()).toMatchObject({ retryAfterS: 60 });
    expect(await retry("999999")).toMatchObject({ retryAfterS: 300 });
    expect(await retry("0")).toMatchObject({ retryAfterS: 1 });
    expect(await retry("abc")).toMatchObject({ retryAfterS: 60 });
  });

  it("orgId not a canonical UUID -> identity_unavailable without any fetch", async () => {
    const s = setup([]);
    expect(await s.run("../x?y=1")).toEqual({ ok: false, kind: "identity_unavailable" });
    expect(s.calls).toHaveLength(0);
  });

  it("canary credential never appears in results or log entries; logs carry only the allowed fields", async () => {
    const cases: (Response | Error)[] = [
      json({ items: items(0, 3) }),
      json({ error: { code: "app_credential_mismatch", message: CANARY } }, 403),
      new TypeError(`fetch failed ${CANARY}`),
      json({ error: { code: CANARY } }, 500),
    ];
    for (const c of cases) {
      const s = setup([c]);
      const r = await s.run();
      expect(JSON.stringify(r)).not.toContain(CANARY);
      expect(JSON.stringify(s.logs)).not.toContain(CANARY);
      expect(s.logs).toHaveLength(1);
      expect(Object.keys(s.logs[0]).sort()).toEqual(
        ["durationMs", "event", "pages", "status", "upstreamCode"].sort(),
      );
      expect(JSON.stringify(s.logs)).not.toContain("example.com");
    }
  });
});
