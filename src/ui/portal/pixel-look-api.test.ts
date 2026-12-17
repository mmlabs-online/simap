import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { lookDtos, refs } from "./test-look";
import { createPixelLookApi } from "./pixel-look-api";

const api = (fn: (path: string, init?: RequestInit) => Promise<Response>) =>
  createPixelLookApi(fn as unknown as ApiFetch);
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const err = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code } }), { status });
const look = refs();

describe("pixel look api", () => {
  it("get/save/reset call /api/me/look with GET/PUT/DELETE; PUT body is the canonical v2 JSON", async () => {
    const fn = vi.fn(async (_p: string, _i?: RequestInit) => ok({ look }));
    await api(fn).get();
    await api(fn).save(look);
    await api(fn).reset();
    const [get, put, del] = fn.mock.calls;
    expect(get![0]).toBe("/api/me/look");
    expect(get![1]).toEqual({ method: "GET" });
    expect(put![0]).toBe("/api/me/look");
    expect(put![1]?.method).toBe("PUT");
    expect(put![1]?.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(put![1]?.body as string)).toEqual(look);
    expect(del![1]).toEqual({ method: "DELETE" });
  });

  it("get: {look:null} -> null; a valid v2 -> value; a malformed look -> internal; network error -> unavailable; ApiAccessError signed_out -> unauthenticated", async () => {
    expect(await api(async () => ok({ look: null })).get()).toEqual({ ok: true, value: null });
    expect(await api(async () => ok({ look })).get()).toEqual({ ok: true, value: look });
    expect(await api(async () => ok({ look: { skin: 1 } })).get()).toEqual({
      ok: false,
      code: "internal",
    });
    const thrower = (e: unknown) =>
      api(async () => {
        throw e;
      });
    expect(await thrower(new Error("offline")).get()).toEqual({ ok: false, code: "unavailable" });
    expect(await thrower(new ApiAccessError("signed_out")).get()).toEqual({
      ok: false,
      code: "unauthenticated",
    });
    expect(await thrower(new ApiAccessError("member_deactivated")).get()).toEqual({
      ok: false,
      code: "member_deactivated",
    });
  });

  it("save: error body code passed through (not_allowed); a null reply -> internal", async () => {
    expect(await api(async () => ok({ look })).save(look)).toEqual({ ok: true, value: look });
    expect(await api(async () => err(422, "not_allowed")).save(look)).toEqual({
      ok: false,
      code: "not_allowed",
    });
    expect(await api(async () => err(404, "not_found")).save(look)).toEqual({
      ok: false,
      code: "not_found",
    });
    expect(await api(async () => ok({ look: null })).save(look)).toEqual({
      ok: false,
      code: "internal",
    });
  });

  it("reset: 200 returns ok null", async () => {
    expect(await api(async () => ok({ look: null })).reset()).toEqual({ ok: true, value: null });
  });

  it("loadOptions / loadItems call the two GET routes; wrong shapes -> internal", async () => {
    const dtos = lookDtos();
    const fn = vi.fn(async (p: string, _i?: RequestInit) =>
      ok(p === "/api/character-options" ? dtos.options : dtos.items),
    );
    expect(await api(fn).loadOptions()).toEqual({ ok: true, value: dtos.options });
    expect(await api(fn).loadItems()).toEqual({ ok: true, value: dtos.items });
    expect(fn.mock.calls.map((c) => c[0])).toEqual([
      "/api/character-options",
      "/api/wardrobe-items",
    ]);
    expect(await api(async () => ok({ colours: 1 })).loadOptions()).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await api(async () => ok({ items: { top: [] } })).loadItems()).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await api(async () => err(503, "unavailable")).loadItems()).toEqual({
      ok: false,
      code: "unavailable",
    });
  });

  it("get tolerates an extra look key (dropped from the value)", async () => {
    expect(await api(async () => ok({ look: { ...look, wings: look.skin } })).get()).toEqual({
      ok: true,
      value: look,
    });
  });

  it("loadItems refuses a body without pet (pets are an upload slot since GAME-043)", async () => {
    const { pet: _pet, ...items } = lookDtos().items.items;
    const res = await api(async () => ok({ items })).loadItems();
    expect(res.ok).toBe(false);
  });

  it("loadItems tolerates an extra slot", async () => {
    const { items } = lookDtos().items;
    const body = { items: { ...items, pet: [] } };
    const res = await api(async () => ok(body)).loadItems();
    expect(res.ok).toBe(true);
  });
});
