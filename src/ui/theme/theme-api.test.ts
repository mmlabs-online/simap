import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { SeasonState } from "@/lib/season";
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

const CH_ALL: SeasonState = { season: "christmas", effects: ["snowfall", "season-cursor"] };
const NONE: SeasonState = { season: null, effects: [] };

describe("theme-api get", () => {
  it("get reads {season, effects}; missing effects -> []; body without season -> internal", async () => {
    const a = fake(() => jsonRes({ season: "christmas", effects: ["season-cursor", "snowfall"] }));
    expect(await a.api.get()).toEqual({ ok: true, value: CH_ALL });
    expect(a.calls[0][0]).toBe("/api/org/settings");
    expect(a.calls[0][1]?.method).toBe("GET");
    expect(await fake(() => jsonRes({ season: "christmas" })).api.get()).toEqual({
      ok: true,
      value: { season: "christmas", effects: [] },
    });
    expect(await fake(() => jsonRes({ season: null, effects: ["snowfall"] })).api.get()).toEqual({
      ok: true,
      value: NONE,
    });
    expect(await fake(() => jsonRes({ season: "easter" })).api.get()).toEqual({
      ok: true,
      value: NONE,
    });
    expect(await fake(() => jsonRes({})).api.get()).toEqual({ ok: false, code: "internal" });
    expect(await fake(() => jsonRes("x")).api.get()).toEqual({ ok: false, code: "internal" });
    expect(await fake(() => new Response("nope")).api.get()).toEqual({
      ok: false,
      code: "internal",
    });
  });
});

describe("theme-api put", () => {
  it("put sends {season, effects} as JSON; an unreadable 2xx returns the sent state; the server state wins", async () => {
    const a = fake(() => jsonRes(CH_ALL));
    await a.api.put(CH_ALL);
    const [path, init] = a.calls[0];
    expect(path).toBe("/api/org/settings");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(init?.body).toBe('{"season":"christmas","effects":["snowfall","season-cursor"]}');
    const b = fake(() => jsonRes(NONE));
    await b.api.put(NONE);
    expect(b.calls[0][1]?.body).toBe('{"season":null,"effects":[]}');
    expect(await fake(() => jsonRes(NONE)).api.put(CH_ALL)).toEqual({ ok: true, value: NONE });
    expect(await fake(() => new Response("")).api.put(CH_ALL)).toEqual({
      ok: true,
      value: CH_ALL,
    });
  });
  it("non-2xx maps the error code; a missing code is internal", async () => {
    const err = (code: string, status: number) => jsonRes({ error: { code } }, status);
    expect(await fake(() => err("forbidden", 403)).api.put(NONE)).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(await fake(() => err("invalid_season", 422)).api.put(NONE)).toEqual({
      ok: false,
      code: "invalid_season",
    });
    expect(await fake(() => err("invalid_effect", 422)).api.put(CH_ALL)).toEqual({
      ok: false,
      code: "invalid_effect",
    });
    expect(await fake(() => jsonRes({}, 500)).api.put(NONE)).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("a thrown ApiAccessError signed_out is unauthenticated; other throws are unavailable", async () => {
    expect(await throwing(new ApiAccessError("signed_out")).put(NONE)).toEqual({
      ok: false,
      code: "unauthenticated",
    });
    expect(await throwing(new Error("net")).get()).toEqual({ ok: false, code: "unavailable" });
  });
});
