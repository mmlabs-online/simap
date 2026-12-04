import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createCharactersApi } from "./characters-api";
import { colour, options, style } from "./test-options";

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const api = (respond: () => Response | Promise<Response>) => {
  const calls: [string, RequestInit | undefined][] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createCharactersApi(fetcher), calls };
};
const body = (c: [string, RequestInit | undefined]) => JSON.parse(c[1]?.body as string);
const ctype = (c: [string, RequestInit | undefined]) =>
  new Headers(c[1]?.headers).get("content-type");

describe("characters-api", () => {
  it("load GETs /api/character-options and returns the DTO", async () => {
    const a = api(() => jsonRes(options()));
    expect(await a.api.load()).toEqual({ ok: true, value: options() });
    expect(a.calls[0][0]).toBe("/api/character-options");
    expect(a.calls[0][1]?.method).toBe("GET");
  });

  it("load: a non-object or missing hairStyles is internal; an error body gives its code", async () => {
    expect(await api(() => jsonRes(null)).api.load()).toEqual({ ok: false, code: "internal" });
    expect(await api(() => jsonRes({ colours: {} })).api.load()).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await api(() => jsonRes({ error: { code: "forbidden" } }, 403)).api.load()).toEqual({
      ok: false,
      code: "forbidden",
    });
  });

  it("createColour POSTs JSON with content-type", async () => {
    const value = { kind: "skin" as const, name: "Tan", hex: "#aabbcc" };
    const a = api(() => jsonRes(colour("skin", 0), 201));
    expect(await a.api.createColour(value)).toEqual({ ok: true, value: colour("skin", 0) });
    expect(a.calls[0][0]).toBe("/api/character-options/colours");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(ctype(a.calls[0])).toBe("application/json");
    expect(body(a.calls[0])).toEqual(value);
  });

  it("patchColour and patchHairStyle PATCH with the encoded id and body", async () => {
    const a = api(() => jsonRes(style(1)));
    await a.api.patchColour("a/b", { hidden: true });
    await a.api.patchHairStyle("s 1", { name: "Bob" });
    expect(a.calls[0][0]).toBe("/api/character-options/colours/a%2Fb");
    expect(a.calls[0][1]?.method).toBe("PATCH");
    expect(body(a.calls[0])).toEqual({ hidden: true });
    expect(a.calls[1][0]).toBe("/api/character-options/hair-styles/s%201");
    expect(body(a.calls[1])).toEqual({ name: "Bob" });
  });

  it("a 409 last_option resolves to its code", async () => {
    const a = api(() => jsonRes({ error: { code: "last_option" } }, 409));
    expect(await a.api.patchColour("x", { hidden: true })).toEqual({
      ok: false,
      code: "last_option",
    });
  });

  it("reorderColours and reorderHairStyles PUT the full id list", async () => {
    const a = api(() => jsonRes({ colours: [], hairStyles: [] }));
    await a.api.reorderColours("hair", ["a", "b"]);
    await a.api.reorderHairStyles(["c"]);
    expect(a.calls[0][0]).toBe("/api/character-options/colours/order");
    expect(a.calls[0][1]?.method).toBe("PUT");
    expect(body(a.calls[0])).toEqual({ kind: "hair", ids: ["a", "b"] });
    expect(a.calls[1][0]).toBe("/api/character-options/hair-styles/order");
    expect(body(a.calls[1])).toEqual({ ids: ["c"] });
    const bad = api(() => jsonRes({ error: { code: "invalid_order" } }, 422));
    expect(await bad.api.reorderHairStyles(["c"])).toEqual({ ok: false, code: "invalid_order" });
  });

  it("a thrown ApiAccessError resolves to its code and never throws", async () => {
    const a = api(() => {
      throw new ApiAccessError("signed_out");
    });
    expect(await a.api.load()).toEqual({ ok: false, code: "unauthenticated" });
  });
});
