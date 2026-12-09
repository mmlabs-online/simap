import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createMissionsApi } from "./missions-api";
import { CID, MID, item, myClaim } from "./fixtures";

type Call = [string, RequestInit | undefined];
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createMissionsApi(fetcher), calls };
}

const PAGE = { items: [item()], nextCursor: null };

describe("lists", () => {
  it("open(): GET /api/missions?limit=20, then &before encoded; reads items, nextCursor and waiting", async () => {
    const a = fake(() => jsonRes({ ...PAGE, nextCursor: "c/1", waiting: 3 }));
    const first = await a.api.open();
    await a.api.open("c/1 x");
    expect(a.calls.map((c) => c[0])).toEqual([
      "/api/missions?limit=20",
      "/api/missions?limit=20&before=c%2F1%20x",
    ]);
    expect(first).toMatchObject({ ok: true, value: { nextCursor: "c/1", waiting: 3 } });
    const none = await fake(() => jsonRes({ ...PAGE, waiting: null })).api.open();
    expect(none).toMatchObject({ ok: true, value: { waiting: null } });
    expect(await fake(() => jsonRes(PAGE)).api.open()).toMatchObject({
      ok: false,
      code: "internal",
    });
  });

  it("manage(), myClaims(): paths and page reading; nextCursor not string or null -> internal", async () => {
    const m = fake(() => jsonRes(PAGE));
    expect((await m.api.manage()).ok).toBe(true);
    const c = fake(() => jsonRes({ items: [myClaim()], nextCursor: null }));
    expect((await c.api.myClaims("z")).ok).toBe(true);
    expect(m.calls[0][0]).toBe("/api/missions/manage?limit=20");
    expect(c.calls[0][0]).toBe("/api/missions/my-claims?limit=20&before=z");
    const bad = await fake(() => jsonRes({ items: [], nextCursor: 5 })).api.manage();
    expect(bad).toMatchObject({ ok: false, code: "internal", status: 200 });
    const badItem = await fake(() =>
      jsonRes({ items: [{ id: "x" }], nextCursor: null }),
    ).api.myClaims();
    expect(badItem).toMatchObject({ ok: false, code: "internal" });
  });

  it("a mission link is kept as a string", async () => {
    const link = "https://forms.example/x";
    const r = await fake(() =>
      jsonRes({ items: [item({ link })], nextCursor: null, waiting: null }),
    ).api.open();
    expect(r.ok && r.value.items[0].link).toBe(link);
  });
});

describe("detail and writes", () => {
  it("detail(id): id is URI-encoded; reads { mission } with pendingClaims array or null", async () => {
    const claims = [
      { id: CID, member: { id: "m", displayName: "Lan" }, createdAt: "2026-12-09T00:00:00Z" },
    ];
    const a = fake(() => jsonRes({ mission: { ...item(), pendingClaims: claims } }));
    const r = await a.api.detail("a/b");
    expect(a.calls[0][0]).toBe("/api/missions/a%2Fb");
    expect(r.ok && r.value.mission.pendingClaims).toHaveLength(1);
    const n = await fake(() => jsonRes({ mission: { ...item(), pendingClaims: null } })).api.detail(
      MID,
    );
    expect(n).toMatchObject({ ok: true, value: { mission: { pendingClaims: null } } });
    const bad = await fake(() =>
      jsonRes({ mission: { ...item(), pendingClaims: [{}] } }),
    ).api.detail(MID);
    expect(bad).toMatchObject({ ok: false, code: "internal" });
  });

  it("create(body): POST JSON, 201 { mission }; 422 invalid_mission with field passes the field", async () => {
    const a = fake(() => jsonRes({ mission: item() }, 201));
    const r = await a.api.create({ title: "T", rewardPoints: 5 });
    expect(r).toMatchObject({ ok: true, status: 201 });
    expect(a.calls[0][0]).toBe("/api/missions");
    expect(a.calls[0][1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(a.calls[0][1]!.body as string)).toEqual({ title: "T", rewardPoints: 5 });
    const bad = await fake(() =>
      jsonRes({ error: { code: "invalid_mission", field: "link" } }, 422),
    ).api.create({ title: "T", rewardPoints: 5 });
    expect(bad).toEqual({ ok: false, code: "invalid_mission", field: "link", status: 422 });
  });

  it("edit: PATCH body; 422 grant_limit keeps limit, cap and remaining", async () => {
    const a = fake(() =>
      jsonRes(
        { error: { code: "grant_limit", limit: "per_grant", cap: 50, remaining: null } },
        422,
      ),
    );
    const r = await a.api.edit(MID, { rewardPoints: 90 });
    expect(a.calls[0][1]).toMatchObject({ method: "PATCH" });
    expect(r).toEqual({
      ok: false,
      code: "grant_limit",
      status: 422,
      limit: "per_grant",
      cap: 50,
      remaining: null,
    });
  });

  it("close: POST without body; claim: POST, 201 { claim }; withdraw: DELETE /claims/mine", async () => {
    const c = fake(() => jsonRes({ mission: item({ status: "closed" }) }));
    await c.api.close(MID);
    expect(c.calls[0][0]).toBe(`/api/missions/${MID}/close`);
    expect(c.calls[0][1]).toEqual({ method: "POST" });
    const d = fake(() => jsonRes({ claim: myClaim() }, 201));
    const r = await d.api.claim(MID);
    expect(r).toMatchObject({ ok: true, status: 201, value: { claim: { id: CID } } });
    expect(d.calls[0]).toEqual([`/api/missions/${MID}/claims`, { method: "POST" }]);
    const w = fake(() => jsonRes({ claim: myClaim({ status: "withdrawn" }) }));
    expect(await w.api.withdraw(MID)).toMatchObject({ ok: true });
    expect(w.calls[0]).toEqual([`/api/missions/${MID}/claims/mine`, { method: "DELETE" }]);
  });

  const report = {
    decision: "approve",
    requested: 2,
    done: [{ id: CID, ledgerEntryId: "l", replay: false }],
    skipped: [{ id: "x", code: "over_budget" }],
    remaining: 10,
  };
  it("decide: body { decision, claimIds, note }; report read; a skipped code missing -> internal", async () => {
    const a = fake(() => jsonRes(report));
    const r = await a.api.decide(MID, { decision: "approve", claimIds: [CID], note: "ok" });
    expect(a.calls[0][0]).toBe(`/api/missions/${MID}/claims/decide`);
    expect(JSON.parse(a.calls[0][1]!.body as string)).toEqual({
      decision: "approve",
      claimIds: [CID],
      note: "ok",
    });
    expect(r).toMatchObject({ ok: true, value: { remaining: 10 } });
    const nullRem = await fake(() => jsonRes({ ...report, remaining: null })).api.decide(MID, {
      decision: "approve",
      claimIds: [CID],
    });
    expect(nullRem.ok).toBe(true);
    const bad = await fake(() => jsonRes({ ...report, skipped: [{ id: "x" }] })).api.decide(MID, {
      decision: "approve",
      claimIds: [CID],
    });
    expect(bad).toMatchObject({ ok: false, code: "internal" });
  });
});

describe("failures", () => {
  it("error body without code -> internal; non-JSON 500 -> internal status 500", async () => {
    expect(await fake(() => jsonRes({ error: {} }, 409)).api.claim(MID)).toEqual({
      ok: false,
      code: "internal",
      status: 409,
    });
    const r = await fake(() => new Response("boom", { status: 500 })).api.claim(MID);
    expect(r).toEqual({ ok: false, code: "internal", status: 500 });
  });

  it("fetch throws -> unavailable status null; ApiAccessError signed_out -> unauthenticated", async () => {
    const down = createMissionsApi((async () => {
      throw new TypeError("network");
    }) as unknown as ApiFetch);
    expect(await down.open()).toEqual({ ok: false, code: "unavailable", status: null });
    const out = createMissionsApi((async () => {
      throw new ApiAccessError("signed_out");
    }) as unknown as ApiFetch);
    expect(await out.open()).toEqual({ ok: false, code: "unauthenticated", status: null });
  });

  it("a 409 mission_closed keeps its code and status", async () => {
    const r = await fake(() => jsonRes({ error: { code: "mission_closed" } }, 409)).api.claim(MID);
    expect(r).toEqual({ ok: false, code: "mission_closed", status: 409 });
  });
});
