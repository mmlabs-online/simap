import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createThemeApi } from "./theme-api";

type Call = [string, RequestInit | undefined];

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createThemeApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const throwing = (e: unknown) =>
  createThemeApi((async () => Promise.reject(e)) as unknown as ApiFetch);

describe("theme-api get", () => {
  it("reads season: christmas, null, and an unknown key as null; GET to /api/org/settings", async () => {
    const a = fake(() => jsonRes({ season: "christmas" }));
    expect(await a.api.get()).toEqual({ ok: true, value: "christmas" });
    expect(a.calls[0][0]).toBe("/api/org/settings");
    expect(a.calls[0][1]?.method).toBe("GET");
    expect(await fake(() => jsonRes({ season: null })).api.get()).toEqual({
      ok: true,
      value: null,
    });
    expect(await fake(() => jsonRes({ season: "easter" })).api.get()).toEqual({
      ok: true,
      value: null,
    });
  });
  it("a body without season or not an object is internal", async () => {
    expect(await fake(() => jsonRes({})).api.get()).toEqual({ ok: false, code: "internal" });
    expect(await fake(() => jsonRes("x")).api.get()).toEqual({ ok: false, code: "internal" });
    expect(await fake(() => new Response("nope")).api.get()).toEqual({
      ok: false,
      code: "internal",
    });
  });
});

describe("theme-api put", () => {
  it("sends PUT with JSON content type and the season, or null", async () => {
    const a = fake(() => jsonRes({ season: "christmas" }));
    await a.api.put("christmas");
    const [path, init] = a.calls[0];
    expect(path).toBe("/api/org/settings");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(init?.body).toBe('{"season":"christmas"}');
    const b = fake(() => jsonRes({ season: null }));
    await b.api.put(null);
    expect(b.calls[0][1]?.body).toBe('{"season":null}');
  });
  it("2xx returns the server's season; an unreadable 2xx body returns the sent season", async () => {
    expect(await fake(() => jsonRes({ season: null })).api.put("christmas")).toEqual({
      ok: true,
      value: null,
    });
    expect(await fake(() => new Response("")).api.put("christmas")).toEqual({
      ok: true,
      value: "christmas",
    });
  });
  it("non-2xx maps the error code; a missing code is internal", async () => {
    const err = (code: string, status: number) => jsonRes({ error: { code } }, status);
    expect(await fake(() => err("forbidden", 403)).api.put(null)).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(await fake(() => err("invalid_season", 422)).api.put(null)).toEqual({
      ok: false,
      code: "invalid_season",
    });
    expect(await fake(() => jsonRes({}, 500)).api.put(null)).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("a thrown ApiAccessError signed_out is unauthenticated; other throws are unavailable", async () => {
    expect(await throwing(new ApiAccessError("signed_out")).put(null)).toEqual({
      ok: false,
      code: "unauthenticated",
    });
    expect(await throwing(new Error("net")).get()).toEqual({ ok: false, code: "unavailable" });
  });
});
