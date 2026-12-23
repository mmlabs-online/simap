import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { POINTS_DEFAULTS, POINTS_SETTINGS_COLUMNS } from "@/lib/points/settings";
import { createPointsApi } from "./points-api";

type Call = [string, RequestInit | undefined];
function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createPointsApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ok = { settings: POINTS_DEFAULTS, updatedAt: null, updatedBy: null };

describe("points-api get", () => {
  it("parses settings with all 20 keys", async () => {
    const a = fake(() => jsonRes(ok));
    expect(await a.api.get()).toEqual({ ok: true, value: POINTS_DEFAULTS });
    expect(a.calls[0][0]).toBe("/api/admin/points/settings");
    expect(a.calls[0][1]?.method).toBe("GET");
  });
  it("a missing or wrong-typed key is internal", async () => {
    const { kudosPoints: _drop, ...missing } = POINTS_DEFAULTS;
    expect(await fake(() => jsonRes({ settings: missing })).api.get()).toEqual({
      ok: false,
      code: "internal",
    });
    const wrong = { settings: { ...POINTS_DEFAULTS, enabled: "yes" } };
    expect(await fake(() => jsonRes(wrong)).api.get()).toEqual({ ok: false, code: "internal" });
    expect(await fake(() => jsonRes({})).api.get()).toEqual({ ok: false, code: "internal" });
  });
  it("a previous server's body without the event switch reads false", async () => {
    const { eventRankingOn: _drop, ...previous } = POINTS_DEFAULTS;
    expect(await fake(() => jsonRes({ settings: previous })).api.get()).toEqual({
      ok: true,
      value: POINTS_DEFAULTS,
    });
  });
  it("non-2xx gives the body's error code; signed_out gives unauthenticated", async () => {
    expect(await fake(() => jsonRes({ error: { code: "forbidden" } }, 403)).api.get()).toEqual({
      ok: false,
      code: "forbidden",
    });
    const api = createPointsApi((async () =>
      Promise.reject(new ApiAccessError("signed_out"))) as unknown as ApiFetch);
    expect(await api.get()).toEqual({ ok: false, code: "unauthenticated" });
  });
});

describe("points-api put", () => {
  it("sends PUT with exactly the 20 keys", async () => {
    const a = fake(() => jsonRes(ok));
    const r = await a.api.put({ ...POINTS_DEFAULTS, enabled: true });
    expect(r.ok).toBe(true);
    const [path, init] = a.calls[0];
    expect(path).toBe("/api/admin/points/settings");
    expect(init?.method).toBe("PUT");
    expect(init?.headers).toEqual({ "content-type": "application/json" });
    const body = JSON.parse(init?.body as string);
    expect(Object.keys(body).sort()).toEqual(Object.keys(POINTS_SETTINGS_COLUMNS).sort());
    expect(body.enabled).toBe(true);
  });
  it("omits the check-in keys when they equal the saved values", async () => {
    const a = fake(() => jsonRes(ok));
    await a.api.put({ ...POINTS_DEFAULTS, enabled: true }, POINTS_DEFAULTS);
    const body = JSON.parse(a.calls[0][1]?.body as string);
    expect(Object.keys(body)).toHaveLength(17);
    expect(body).not.toHaveProperty("checkinOn");
    expect(body).not.toHaveProperty("checkinPoints");
  });
  it("sends all the keys but the unchanged event switch when the check-in rule changed", async () => {
    for (const change of [{ checkinOn: true }, { checkinPoints: 3 }]) {
      const a = fake(() => jsonRes(ok));
      await a.api.put({ ...POINTS_DEFAULTS, ...change }, POINTS_DEFAULTS);
      const body = JSON.parse(a.calls[0][1]?.body as string);
      expect(Object.keys(body)).toHaveLength(19);
      expect(body).not.toHaveProperty("eventRankingOn");
      expect(body).toMatchObject(change);
    }
  });
  it("sends the event switch only when it changed", async () => {
    const a = fake(() => jsonRes(ok));
    await a.api.put({ ...POINTS_DEFAULTS, eventRankingOn: true }, POINTS_DEFAULTS);
    expect(JSON.parse(a.calls[0][1]?.body as string).eventRankingOn).toBe(true);
  });
  it("422 gives invalid_points", async () => {
    const a = fake(() => jsonRes({ error: { code: "invalid_points" } }, 422));
    expect(await a.api.put(POINTS_DEFAULTS)).toEqual({ ok: false, code: "invalid_points" });
  });
  it("a 2xx with an unreadable body returns the sent settings", async () => {
    const a = fake(() => new Response("nope"));
    expect(await a.api.put(POINTS_DEFAULTS)).toEqual({ ok: true, value: POINTS_DEFAULTS });
  });
});
