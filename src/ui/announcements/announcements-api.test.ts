import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createAnnouncementsApi } from "./announcements-api";

type Call = [string, RequestInit | undefined];
function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createAnnouncementsApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const input = { requestId: "r", title: "T", versionLabel: null, body: "B" };

describe("announcements-api", () => {
  it("history GETs /api/announcements, with ?cursor=<encoded> for Load more; reads {items,nextCursor}", async () => {
    const a = fake(() => jsonRes({ items: [{ id: "1" }], nextCursor: "c+/=" }));
    expect(await a.api.history()).toEqual({
      ok: true,
      value: { items: [{ id: "1" }], nextCursor: "c+/=" },
      status: 200,
    });
    await a.api.history("c+/=");
    expect(a.calls[0][0]).toBe("/api/announcements");
    expect(a.calls[1][0]).toBe("/api/announcements?cursor=c%2B%2F%3D");
  });
  it("history: malformed body is internal", async () => {
    expect(await fake(() => jsonRes({ items: "no" })).api.history()).toEqual({
      ok: false,
      code: "internal",
      status: 200,
    });
  });
  it("publish POSTs JSON with exactly requestId, title, versionLabel, body; 201 and 200 are ok", async () => {
    for (const status of [201, 200]) {
      const a = fake(() => jsonRes({ announcement: { id: "1" } }, status));
      const r = await a.api.publish(input);
      expect(r).toMatchObject({ ok: true, status });
      expect(a.calls[0][1]?.method).toBe("POST");
      expect(JSON.parse(a.calls[0][1]?.body as string)).toEqual(input);
    }
  });
  it("publish: 422 keeps the code; a network throw is unavailable with no status; signed_out is unauthenticated", async () => {
    expect(
      await fake(() => jsonRes({ error: { code: "invalid_title" } }, 422)).api.publish(input),
    ).toEqual({ ok: false, code: "invalid_title", status: 422 });
    expect(
      await fake(() => {
        throw new Error("net");
      }).api.publish(input),
    ).toEqual({ ok: false, code: "unavailable", status: null });
    expect(
      await fake(() => {
        throw new ApiAccessError("signed_out");
      }).api.publish(input),
    ).toEqual({ ok: false, code: "unauthenticated", status: null });
  });
  it("publish: a 2xx with an unreadable body is ok:false with the 2xx status", async () => {
    expect(await fake(() => new Response("nope", { status: 201 })).api.publish(input)).toEqual({
      ok: false,
      code: "internal",
      status: 201,
    });
  });
  it("withdraw POSTs the encoded id path; 409 is not_current, 404 is not_found", async () => {
    const a = fake(() => jsonRes({ error: { code: "not_current" } }, 409));
    expect(await a.api.withdraw("a/b")).toEqual({ ok: false, code: "not_current", status: 409 });
    expect(a.calls[0][0]).toBe("/api/announcements/a%2Fb/withdraw");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(
      await fake(() => jsonRes({ error: { code: "not_found" } }, 404)).api.withdraw("x"),
    ).toMatchObject({ code: "not_found", status: 404 });
  });
});
