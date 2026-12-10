import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { item, wardrobeItems } from "./test-wardrobe";
import { createWardrobeApi } from "./wardrobe-api";

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const api = (respond: () => Response | Promise<Response>) => {
  const calls: [string, RequestInit | undefined][] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createWardrobeApi(fetcher), calls };
};
const body = (c: [string, RequestInit | undefined]) => JSON.parse(c[1]?.body as string);
const ctype = (c: [string, RequestInit | undefined]) =>
  new Headers(c[1]?.headers).get("content-type");

describe("wardrobe-api", () => {
  it("load GETs /api/wardrobe-items and returns the DTO", async () => {
    const a = api(() => jsonRes(wardrobeItems()));
    expect(await a.api.load()).toEqual({ ok: true, value: wardrobeItems() });
    expect(a.calls[0][0]).toBe("/api/wardrobe-items");
    expect(a.calls[0][1]?.method).toBe("GET");
  });

  it("load: a missing items object is internal; an error body gives its code", async () => {
    expect(await api(() => jsonRes(null)).api.load()).toEqual({ ok: false, code: "internal" });
    expect(await api(() => jsonRes({})).api.load()).toEqual({ ok: false, code: "internal" });
    expect(await api(() => jsonRes({ error: { code: "forbidden" } }, 403)).api.load()).toEqual({
      ok: false,
      code: "forbidden",
    });
  });

  it("patchItem PATCHes with the encoded id, JSON body and content-type", async () => {
    const a = api(() => jsonRes(item("face", 0)));
    expect(await a.api.patchItem("a/b", { hidden: true })).toEqual({
      ok: true,
      value: item("face", 0),
    });
    expect(a.calls[0][0]).toBe("/api/wardrobe-items/a%2Fb");
    expect(a.calls[0][1]?.method).toBe("PATCH");
    expect(ctype(a.calls[0])).toBe("application/json");
    expect(body(a.calls[0])).toEqual({ hidden: true });
  });

  it("patchItem sends { price: 250 } and { price: null } as JSON", async () => {
    const a = api(() => jsonRes(item("face", 0)));
    await a.api.patchItem("face-0", { price: 250 });
    await a.api.patchItem("face-0", { price: null });
    expect(body(a.calls[0])).toEqual({ price: 250 });
    expect(body(a.calls[1])).toEqual({ price: null });
  });

  it("reorderItems PUTs {slot, ids}, reads the items key and returns 422 invalid_order", async () => {
    const list = [item("face", 1), item("face", 0)];
    const a = api(() => jsonRes({ items: list }));
    expect(await a.api.reorderItems("face", ["face-1", "face-0"])).toEqual({
      ok: true,
      value: list,
    });
    expect(a.calls[0][0]).toBe("/api/wardrobe-items/order");
    expect(a.calls[0][1]?.method).toBe("PUT");
    expect(body(a.calls[0])).toEqual({ slot: "face", ids: ["face-1", "face-0"] });
    const bad = api(() => jsonRes({ error: { code: "invalid_order" } }, 422));
    expect(await bad.api.reorderItems("face", [])).toEqual({ ok: false, code: "invalid_order" });
  });

  it("createItem POSTs the query with an image/png Blob of the same size and returns the DTO", async () => {
    const created = item("top", 5, { builtinKey: null });
    const a = api(() => jsonRes(created, 201));
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(await a.api.createItem("slot=top&name=x&licence=confirmed", bytes)).toEqual({
      ok: true,
      value: created,
    });
    expect(a.calls[0][0]).toBe("/api/wardrobe-items?slot=top&name=x&licence=confirmed");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(ctype(a.calls[0])).toBe("image/png");
    const blob = a.calls[0][1]?.body as Blob;
    expect(blob.size).toBe(4);
    expect(blob.type).toBe("image/png");
  });

  it("replaceSheet PUTs the encoded id with licence=confirmed and an image/png Blob", async () => {
    const a = api(() => jsonRes(item("top", 5, { builtinKey: null })));
    await a.api.replaceSheet("a/b", new Uint8Array([9]));
    expect(a.calls[0][0]).toBe("/api/wardrobe-items/a%2Fb/sheet?licence=confirmed");
    expect(a.calls[0][1]?.method).toBe("PUT");
    expect(ctype(a.calls[0])).toBe("image/png");
    expect((a.calls[0][1]?.body as Blob).type).toBe("image/png");
  });

  it("a 422 missing_frame body keeps the server cells", async () => {
    const a = api(() => jsonRes({ error: { code: "missing_frame", cells: ["s", "e"] } }, 422));
    expect(await a.api.createItem("q", new Uint8Array(1))).toEqual({
      ok: false,
      code: "missing_frame",
      cells: ["s", "e"],
    });
  });

  it("a thrown ApiAccessError resolves to its code and never throws", async () => {
    const a = api(() => {
      throw new ApiAccessError("signed_out");
    });
    expect(await a.api.load()).toEqual({ ok: false, code: "unauthenticated" });
  });
});
