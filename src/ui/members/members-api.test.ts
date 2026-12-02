import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createMembersApi } from "./members-api";
import { listQuery } from "./members-state";

type Call = { path: string; init: RequestInit };
function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init: RequestInit) => {
    calls.push({ path, init });
    return respond();
  }) as unknown as ApiFetch;
  return { api: createMembersApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const page = { items: [], nextCursor: null, groups: [] };

describe("members-api", () => {
  it("list builds status and limit, adds q only when non-blank, encodes the cursor", async () => {
    const a = fake(() => jsonRes(page));
    await a.api.list(listQuery("  ", "active"));
    expect(a.calls[0].path).toBe("/api/members?status=active&limit=50");
    await a.api.list(listQuery(" Ánh ", "all"), "a b/c");
    const url = new URL(a.calls[1].path, "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      status: "all",
      limit: "50",
      q: "Ánh",
      cursor: "a b/c",
    });
    expect(a.calls[1].path).toContain("cursor=a+b%2Fc");
  });

  it("list rejects a malformed body", async () => {
    for (const body of [{ items: [] }, { ...page, groups: null }, { ...page, nextCursor: 3 }]) {
      const a = fake(() => jsonRes(body));
      expect(await a.api.list(listQuery("", "active"))).toEqual({ ok: false, code: "internal" });
    }
  });

  it("update PATCHes the encoded id with a JSON body incl. a null code", async () => {
    const a = fake(() => jsonRes({ id: "m/1" }));
    const r = await a.api.update("m/1", { employeeCode: null, displayName: "Nguyễn" });
    expect(r.ok).toBe(true);
    expect(a.calls[0].path).toBe("/api/members/m%2F1");
    expect(a.calls[0].init.method).toBe("PATCH");
    expect(JSON.parse(a.calls[0].init.body as string)).toEqual({
      employeeCode: null,
      displayName: "Nguyễn",
    });
  });

  it("impact, deactivate and reactivate hit their endpoints", async () => {
    const a = fake(() => jsonRes({}));
    await a.api.impact("m1");
    expect(a.calls[0].path).toBe("/api/members/m1/deactivation-impact");
    expect(a.calls[0].init.method).toBe("GET");
    await a.api.deactivate("m1", true);
    await a.api.deactivate("m1", false);
    expect(a.calls[1].path).toBe("/api/members/m1/deactivate");
    expect(a.calls[1].init.method).toBe("POST");
    expect(JSON.parse(a.calls[1].init.body as string)).toEqual({ release: true });
    expect(JSON.parse(a.calls[2].init.body as string)).toEqual({ release: false });
    await a.api.reactivate("m1");
    expect(a.calls[3].path).toBe("/api/members/m1/reactivate");
    expect(a.calls[3].init.method).toBe("POST");
  });

  it("maps errors to codes", async () => {
    const coded = fake(() => jsonRes({ error: { code: "member_not_empty" } }, 409));
    expect(await coded.api.deactivate("m1", false)).toEqual({
      ok: false,
      code: "member_not_empty",
    });
    const plain = fake(() => new Response("oops", { status: 500 }));
    expect(await plain.api.reactivate("m1")).toEqual({ ok: false, code: "internal" });
    const signedOut = createMembersApi((async () => {
      throw new ApiAccessError("signed_out");
    }) as unknown as ApiFetch);
    expect(await signedOut.reactivate("m1")).toEqual({ ok: false, code: "unauthenticated" });
    const down = createMembersApi((async () => {
      throw new TypeError("network");
    }) as unknown as ApiFetch);
    expect(await down.reactivate("m1")).toEqual({ ok: false, code: "unavailable" });
  });

  it("invitations returns items and rejects a non-array", async () => {
    const ok = fake(() => jsonRes({ items: [{ id: "i1" }] }));
    expect(await ok.api.invitations()).toEqual({ ok: true, value: [{ id: "i1" }] });
    expect(ok.calls[0].path).toBe("/api/members/invitations");
    const bad = fake(() => jsonRes({ items: "x" }));
    expect(await bad.api.invitations()).toEqual({ ok: false, code: "internal" });
  });
});

describe("members-api photos (SIM-046.2)", () => {
  const img = (type: string) => () =>
    new Response(new Uint8Array([1, 2]), { headers: { "content-type": type } });
  it("getPhoto GETs /api/members/<encoded id>/photo; png and jpeg ok; text/html -> internal; 404 -> not_found", async () => {
    const a = fake(img("image/png"));
    const r = await a.api.getPhoto("a/b");
    expect(r.ok && r.value.size).toBe(2);
    expect(a.calls[0].path).toBe("/api/members/a%2Fb/photo");
    expect((await fake(img("image/jpeg")).api.getPhoto("a")).ok).toBe(true);
    expect(await fake(img("text/html")).api.getPhoto("a")).toEqual({
      ok: false,
      code: "internal",
    });
    const nf = fake(() => jsonRes({ error: { code: "not_found" } }, 404));
    expect(await nf.api.getPhoto("a")).toEqual({ ok: false, code: "not_found" });
  });
  it("removePhoto sends DELETE /api/members/<id>/photo; 204 -> ok; 403 -> forbidden", async () => {
    const a = fake(() => new Response(null, { status: 204 }));
    expect(await a.api.removePhoto("a/b")).toEqual({ ok: true, value: null });
    expect(a.calls[0].path).toBe("/api/members/a%2Fb/photo");
    expect(a.calls[0].init.method).toBe("DELETE");
    const f = fake(() => jsonRes({ error: { code: "forbidden" } }, 403));
    expect(await f.api.removePhoto("a")).toEqual({ ok: false, code: "forbidden" });
  });

  it("syncState GETs /api/members/sync and rejects a malformed body", async () => {
    const state = {
      enabled: true,
      lastSuccessAt: null,
      lastAttemptAt: null,
      lastResult: null,
      counts: null,
    };
    const a = fake(() => jsonRes(state));
    expect(await a.api.syncState()).toEqual({ ok: true, value: state });
    expect(a.calls[0]).toMatchObject({ path: "/api/members/sync", init: { method: "GET" } });
    const bad = fake(() => jsonRes({ nope: 1 }));
    expect(await bad.api.syncState()).toEqual({ ok: false, code: "internal" });
  });

  it("sync POSTs the mode, parses the body and passes error codes through", async () => {
    const body = { ran: true, state: { enabled: true } };
    const a = fake(() => jsonRes(body));
    expect(await a.api.sync("auto")).toEqual({ ok: true, value: body });
    expect(a.calls[0].init.method).toBe("POST");
    expect(JSON.parse(a.calls[0].init.body as string)).toEqual({ mode: "auto" });
    const bad = fake(() => jsonRes({ ran: "yes" }));
    expect(await bad.api.sync("now")).toEqual({ ok: false, code: "internal" });
    for (const code of [
      "sync_disabled",
      "sync_in_progress",
      "identity_unavailable",
      "rate_limited",
    ]) {
      const e = fake(() => jsonRes({ error: { code } }, 409));
      expect(await e.api.sync("now")).toEqual({ ok: false, code });
    }
  });

  it("requestRemoval posts to /removal and validates {sub, member}; recordRemoved posts to /removed; error codes pass through", async () => {
    const ok = fake(() => jsonRes({ sub: "s1", member: { id: "m1" } }));
    expect(await ok.api.requestRemoval("m 1")).toEqual({
      ok: true,
      value: { sub: "s1", member: { id: "m1" } },
    });
    expect(ok.calls[0].path).toBe("/api/members/m%201/removal");
    expect(ok.calls[0].init.method).toBe("POST");
    for (const body of [{}, { sub: "s1" }, { sub: 1, member: { id: "m1" } }]) {
      expect(await fake(() => jsonRes(body)).api.requestRemoval("m1")).toEqual({
        ok: false,
        code: "internal",
      });
    }
    const rec = fake(() => jsonRes({ id: "m1" }));
    expect(await rec.api.recordRemoved("m1")).toEqual({ ok: true, value: { id: "m1" } });
    expect(rec.calls[0].path).toBe("/api/members/m1/removed");
    expect(rec.calls[0].init.method).toBe("POST");
    const refused = fake(() => jsonRes({ error: { code: "removal_not_requested" } }, 409));
    expect(await refused.api.recordRemoved("m1")).toEqual({
      ok: false,
      code: "removal_not_requested",
    });
    const self = fake(() => jsonRes({ error: { code: "cannot_deactivate_self" } }, 409));
    expect(await self.api.requestRemoval("m1")).toEqual({
      ok: false,
      code: "cannot_deactivate_self",
    });
  });
});
