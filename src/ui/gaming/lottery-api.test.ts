import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { draw, lotteryState, result } from "./lottery-fixtures";
import { createLotteryApi, readState } from "./lottery-api";

type Call = [string, RequestInit | undefined];
function fake(respond: (n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const perf = [10, 50];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond(calls.length);
  }) as unknown as ApiFetch;
  return { api: createLotteryApi(fetcher, () => perf.shift() ?? 99), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const err = (code: string, status: number, extra: object = {}) =>
  jsonRes({ error: { code, ...extra } }, status);

describe("lottery-api state", () => {
  it("state() returns the state with sent/received perf times; malformed body → internal", async () => {
    const s = lotteryState();
    const a = fake(() => jsonRes(s));
    expect(await a.api.state()).toEqual({
      ok: true,
      value: { state: s, sentAtPerf: 10, receivedAtPerf: 50 },
    });
    expect(a.calls[0]![0]).toBe("/api/lottery");
    expect(await fake(() => jsonRes({ nope: 1 })).api.state()).toEqual({
      ok: false,
      code: "internal",
      status: 200,
    });
    expect(await fake(() => err("unauthenticated", 401)).api.state()).toMatchObject({
      code: "unauthenticated",
      status: 401,
    });
  });

  it("readState rejects missing arrays, wrong draw shapes, a non-boolean enabled", () => {
    const s = lotteryState({ selling: draw(), results: [result()] });
    expect(readState(s)).toBe(s);
    const { results: _r, ...noResults } = s;
    expect(readState(noResults)).toBeUndefined();
    expect(readState({ ...s, selling: { id: "x" } })).toBeUndefined();
    expect(readState({ ...s, enabled: "yes" })).toBeUndefined();
    expect(readState({ ...s, results: [{ id: "x" }] })).toBeUndefined();
    expect(readState(null)).toBeUndefined();
  });

  it("readState rejects a bad matchRule or a string twoDigitPrize, accepts them absent", () => {
    const s = lotteryState();
    expect(readState(s)).toBe(s);
    const sel = (extra: Record<string, unknown>) => ({ ...s, selling: { ...s.selling, ...extra } });
    expect(readState(sel({ matchRule: "any_order", twoDigitPrize: 100 }))).toBeDefined();
    expect(readState(sel({ matchRule: "x" }))).toBeUndefined();
    expect(readState(sel({ twoDigitPrize: "100" }))).toBeUndefined();
    const res = (extra: Record<string, unknown>) => ({
      ...s,
      results: [result(), { ...result(), ...extra }],
    });
    expect(readState(res({ matchRule: "any_order", twoDigitTicketCount: 3 }))).toBeDefined();
    expect(readState(res({ matchRule: 1 }))).toBeUndefined();
    expect(readState(res({ twoDigitTicketCount: "3" }))).toBeUndefined();
  });

  it("readState keeps the kiosk w/h, fills 1 x 1 when an older server sends none, rejects a non-number w", () => {
    const s = lotteryState();
    expect(readState(s)?.kiosk).toMatchObject({ w: 2, h: 1 });
    const { w: _w, h: _h, ...old } = s.kiosk!;
    expect(readState({ ...s, kiosk: old })?.kiosk).toMatchObject({ w: 1, h: 1 });
    expect(readState({ ...s, kiosk: { ...old, w: "2" } })).toBeUndefined();
  });
});

describe("lottery-api buy", () => {
  const input = { requestId: "q1", drawId: "d1", numbers: ["047"], expectedPrice: 5 };
  const ok = { drawId: "d1", drawNo: 12, tickets: [], charged: 5, balance: 95 };

  it("buy() posts the exact body; 201 and 200 (replay) are ok", async () => {
    const a = fake(() => jsonRes(ok, 201));
    expect(await a.api.buy(input)).toEqual({ ok: true, value: ok });
    expect(a.calls[0]![0]).toBe("/api/lottery/tickets");
    expect(a.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(a.calls[0]![1]?.body as string)).toEqual(input);
    expect(await fake(() => jsonRes(ok, 200)).api.buy(input)).toEqual({ ok: true, value: ok });
  });

  it("draw_closed carries next; ticket_cap carries remaining", async () => {
    const next = {
      id: "d2",
      drawNo: 13,
      salesCloseAt: "2026-12-15T12:59:00Z",
      drawAt: "2026-12-15T13:00:00Z",
      ticketPrice: 5,
    };
    expect(await fake(() => err("draw_closed", 409, { next })).api.buy(input)).toEqual({
      ok: false,
      code: "draw_closed",
      status: 409,
      next,
    });
    expect(
      await fake(() => err("ticket_cap", 422, { cap: 500, remaining: 3 })).api.buy(input),
    ).toMatchObject({ code: "ticket_cap", status: 422, remaining: 3, cap: 500 });
    expect(await fake(() => err("draw_closed", 409, { next: { id: 1 } })).api.buy(input)).toEqual({
      ok: false,
      code: "draw_closed",
      status: 409,
    });
  });

  it("network error → status null; ApiAccessError → status null", async () => {
    const down = createLotteryApi((async () =>
      Promise.reject(new Error("net"))) as unknown as ApiFetch);
    expect(await down.buy(input)).toEqual({ ok: false, code: "unavailable", status: null });
    const out = createLotteryApi((async () =>
      Promise.reject(new ApiAccessError("signed_out"))) as unknown as ApiFetch);
    expect(await out.buy(input)).toEqual({ ok: false, code: "unauthenticated", status: null });
    expect(await fake(() => new Response("oops", { status: 500 })).api.buy(input)).toEqual({
      ok: false,
      code: "internal",
      status: 500,
    });
  });
});
