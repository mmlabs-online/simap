import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { LOTTERY_SETTINGS_DEFAULTS, type LotteryAdminView } from "@/lib/lottery/settings";
import { createGamingApi } from "./gaming-api";

type Call = [string, RequestInit | undefined];
function fake(respond: (n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond(calls.length);
  }) as unknown as ApiFetch;
  return { api: createGamingApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const view: LotteryAdminView = {
  settings: LOTTERY_SETTINGS_DEFAULTS,
  pointsOn: true,
  draw: { drawNo: 3, drawAt: "2026-12-16T09:00:00.000000Z", jackpot: 1200, ticketsSold: 2 },
  kiosk: { roomCode: "C302", roomName: "Room", roomDisabled: false },
};

describe("gaming-api get", () => {
  it("a full view is ok; GET /api/lottery/settings", async () => {
    const a = fake(() => jsonRes(view));
    expect(await a.api.get()).toEqual({ ok: true, value: view });
    expect(a.calls[0]![0]).toBe("/api/lottery/settings");
    expect(a.calls[0]![1]?.method).toBe("GET");
    const empty = { ...view, draw: null, kiosk: null };
    expect(await fake(() => jsonRes(empty)).api.get()).toEqual({ ok: true, value: empty });
  });

  it("a missing or mistyped key is internal", async () => {
    const { pointsOn: _drop, ...missing } = view;
    for (const body of [
      missing,
      { ...view, settings: { ...view.settings, ticketPrice: "10" } },
      { ...view, draw: { drawNo: 1 } },
      {},
    ]) {
      expect(await fake(() => jsonRes(body)).api.get()).toEqual({ ok: false, code: "internal" });
    }
  });

  it("an error body gives its code; signed_out is unauthenticated; a fetch throw is unavailable", async () => {
    expect(await fake(() => jsonRes({ error: { code: "forbidden" } }, 403)).api.get()).toEqual({
      ok: false,
      code: "forbidden",
    });
    const signedOut = createGamingApi((async () =>
      Promise.reject(new ApiAccessError("signed_out"))) as unknown as ApiFetch);
    expect(await signedOut.get()).toEqual({ ok: false, code: "unauthenticated" });
    const down = createGamingApi((async () =>
      Promise.reject(new Error("net"))) as unknown as ApiFetch);
    expect(await down.get()).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("gaming-api put", () => {
  it("sends PUT with exactly the six keys and returns the view", async () => {
    const a = fake(() => jsonRes(view));
    const r = await a.api.put({ ...LOTTERY_SETTINGS_DEFAULTS, enabled: true });
    expect(r).toEqual({ ok: true, value: view });
    expect(a.calls[0]![1]?.method).toBe("PUT");
    const sent = JSON.parse(String(a.calls[0]![1]?.body));
    expect(Object.keys(sent).sort()).toEqual(
      [
        "enabled",
        "intervalMinutes",
        "showWinnerNames",
        "startingJackpot",
        "ticketPrice",
        "twoDigitPrize",
      ].sort(),
    );
  });

  it("422 gives code and field; an unknown field value is dropped", async () => {
    const r = await fake(() =>
      jsonRes({ error: { code: "invalid_settings", field: "ticketPrice" } }, 422),
    ).api.put(LOTTERY_SETTINGS_DEFAULTS);
    expect(r).toEqual({ ok: false, code: "invalid_settings", field: "ticketPrice" });
    const r2 = await fake(() =>
      jsonRes({ error: { code: "invalid_settings", field: "ticketCap" } }, 422),
    ).api.put(LOTTERY_SETTINGS_DEFAULTS);
    expect(r2).toEqual({ ok: false, code: "invalid_settings" });
  });

  it("422 drawInterval is passed through", async () => {
    const r = await fake(() =>
      jsonRes({ error: { code: "invalid_settings", field: "drawInterval" } }, 422),
    ).api.put(LOTTERY_SETTINGS_DEFAULTS);
    expect(r).toEqual({ ok: false, code: "invalid_settings", field: "drawInterval" });
  });

  it("the prize field maps from a 422", async () => {
    const r = await fake(() =>
      jsonRes({ error: { code: "invalid_settings", field: "twoDigitPrize" } }, 422),
    ).api.put(LOTTERY_SETTINGS_DEFAULTS);
    expect(r).toEqual({ ok: false, code: "invalid_settings", field: "twoDigitPrize" });
  });

  it("a 2xx with an unreadable body reads the view again", async () => {
    const a = fake((n) => (n === 1 ? new Response("not json", { status: 200 }) : jsonRes(view)));
    expect(await a.api.put(LOTTERY_SETTINGS_DEFAULTS)).toEqual({ ok: true, value: view });
    expect(a.calls.map((c) => c[1]?.method)).toEqual(["PUT", "GET"]);
  });
});
