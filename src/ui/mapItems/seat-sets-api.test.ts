import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createSeatSetsApi } from "./seat-sets-api";
import { seatSet } from "./test-items";

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const api = (respond: () => Response | Promise<Response>) => {
  const calls: [string, RequestInit | undefined][] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createSeatSetsApi(fetcher), calls };
};

describe("seat-sets-api", () => {
  it("list reads sets from GET /api/seat-sets; a non-array sets gives internal", async () => {
    const a = api(() => jsonRes({ sets: [seatSet()] }));
    expect(await a.api.list()).toEqual({ ok: true, value: [seatSet()] });
    expect(a.calls[0][0]).toBe("/api/seat-sets");
    expect(a.calls[0][1]?.method).toBe("GET");
    expect(await api(() => jsonRes({ sets: 1 })).api.list()).toEqual({
      ok: false,
      code: "internal",
    });
  });

  it("create POSTs JSON with content-type and returns the 201 DTO", async () => {
    const body = { name: "A", mode: "desk" as const, deskKey: "d", chairKey: null, hidden: false };
    const a = api(() => jsonRes(seatSet(), 201));
    expect(await a.api.create(body)).toEqual({ ok: true, value: seatSet() });
    expect(a.calls[0][0]).toBe("/api/seat-sets");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(new Headers(a.calls[0][1]?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(a.calls[0][1]?.body as string)).toEqual(body);
  });

  it("patch PATCHes /api/seat-sets/<encoded id> with the JSON body", async () => {
    const a = api(() => jsonRes(seatSet()));
    await a.api.patch("a/b", { hidden: true });
    expect(a.calls[0][0]).toBe("/api/seat-sets/a%2Fb");
    expect(a.calls[0][1]?.method).toBe("PATCH");
    expect(JSON.parse(a.calls[0][1]?.body as string)).toEqual({ hidden: true });
  });

  it("409 item_in_use keeps rooms; 422 returns the code", async () => {
    const r = api(() => jsonRes({ error: { code: "item_in_use", rooms: 2 } }, 409));
    expect(await r.api.patch("x", { mode: "desk" })).toEqual({
      ok: false,
      code: "item_in_use",
      rooms: 2,
    });
    const s = api(() => jsonRes({ error: { code: "seat_set_item_invalid" } }, 422));
    expect(await s.api.patch("x", { deskKey: "k" })).toEqual({
      ok: false,
      code: "seat_set_item_invalid",
    });
  });

  it("ApiAccessError signed_out gives unauthenticated; a fetch throw gives unavailable", async () => {
    const t = (e: unknown) =>
      createSeatSetsApi((async () => Promise.reject(e)) as unknown as ApiFetch);
    expect(await t(new ApiAccessError("signed_out")).list()).toEqual({
      ok: false,
      code: "unauthenticated",
    });
    expect(await t(new Error("net")).list()).toEqual({ ok: false, code: "unavailable" });
  });

  it("getArtImage GETs the encoded art path; a png blob is ok, another type is internal", async () => {
    const png = () => new Response(new Blob([new Uint8Array([1])], { type: "image/png" }));
    const a = api(png);
    const r = await a.api.getArtImage("a/b", "desk", "e");
    expect(r.ok).toBe(true);
    expect(a.calls[0][0]).toBe("/api/seat-sets/a%2Fb/art/desk/e/image");
    expect(a.calls[0][1]?.method).toBe("GET");
    const bad = api(() => new Response(new Blob(["x"], { type: "text/plain" })));
    expect(await bad.api.getArtImage("x", "chair", "s")).toEqual({ ok: false, code: "internal" });
  });

  it("putImage PUTs image/png bytes to the same path and returns the DTO", async () => {
    const a = api(() => jsonRes(seatSet()));
    expect(await a.api.putImage("a/b", "chair", "n", new Uint8Array([1, 2]))).toEqual({
      ok: true,
      value: seatSet(),
    });
    expect(a.calls[0][0]).toBe("/api/seat-sets/a%2Fb/art/chair/n/image");
    expect(a.calls[0][1]?.method).toBe("PUT");
    expect(new Headers(a.calls[0][1]?.headers).get("content-type")).toBe("image/png");
    expect((a.calls[0][1]?.body as Blob).type).toBe("image/png");
  });

  it("deleteImage DELETEs the same path and resolves ok null on 204; 409 image_changed returns the code", async () => {
    const a = api(() => new Response(null, { status: 204 }));
    expect(await a.api.deleteImage("a/b", "desk", "s")).toEqual({ ok: true, value: null });
    expect(a.calls[0][0]).toBe("/api/seat-sets/a%2Fb/art/desk/s/image");
    expect(a.calls[0][1]?.method).toBe("DELETE");
    const c = api(() => jsonRes({ error: { code: "image_changed" } }, 409));
    expect(await c.api.deleteImage("x", "desk", "s")).toEqual({ ok: false, code: "image_changed" });
  });
});
