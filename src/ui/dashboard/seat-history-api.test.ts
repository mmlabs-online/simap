import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { SeatHistoryDto } from "@/lib/dashboard/seat-history";
import { createSeatHistoryApi } from "./seat-history-api";

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const apiWith = (respond: () => Response | Promise<Response>) =>
  createSeatHistoryApi((async () => respond()) as unknown as ApiFetch);

const dto = (range: 30 | 90 | 365 = 30): SeatHistoryDto => ({
  range,
  scope: { kind: "org" },
  from: "2026-01-01",
  to: "2026-01-30",
  firstDataDay: null,
  generatedAt: "2026-01-30T00:00:00.000Z",
  days: Array.from({ length: range }, (_, i) => ({ day: `d${i}`, total: null, assigned: null })),
});

const record = () => {
  const calls: [string, RequestInit | undefined][] = [];
  const api = createSeatHistoryApi((async (p: string, i?: RequestInit) => {
    calls.push([p, i]);
    return jsonRes(dto());
  }) as unknown as ApiFetch);
  return { api, calls };
};

describe("seat-history-api get", () => {
  it("org query", async () => {
    const { api, calls } = record();
    expect((await api.get({ range: 30, roomId: null })).ok).toBe(true);
    expect(calls[0]![0]).toBe("/api/dashboard/seat-history?range=30");
    expect(calls[0]![1]?.method).toBe("GET");
  });
  it("room query", async () => {
    const { api, calls } = record();
    await api.get({ range: 90, roomId: "r-1" });
    await api.get({ range: 365, roomId: null });
    expect(calls[0]![0]).toBe("/api/dashboard/seat-history?range=90&room=r-1");
    expect(calls[1]![0]).toBe("/api/dashboard/seat-history?range=365");
  });
  it.each([
    [404, "not_found"],
    [403, "forbidden"],
    [503, "unavailable"],
  ])("non-ok %s returns the code", async (status, code) => {
    const api = apiWith(() => jsonRes({ error: { code } }, status));
    expect(await api.get({ range: 30, roomId: null })).toEqual({ ok: false, code });
  });
  it("signed_out maps to unauthenticated; a thrown fetch is unavailable", async () => {
    const q = { range: 30 as const, roomId: null };
    const a = createSeatHistoryApi((async () =>
      Promise.reject(new ApiAccessError("signed_out"))) as unknown as ApiFetch);
    expect(await a.get(q)).toEqual({ ok: false, code: "unauthenticated" });
    const b = createSeatHistoryApi((async () =>
      Promise.reject(new Error("x"))) as unknown as ApiFetch);
    expect(await b.get(q)).toEqual({ ok: false, code: "unavailable" });
  });
  it.each([
    ["empty object", {}],
    ["days not an array", { ...dto(), days: "x" }],
    ["wrong length", { ...dto(), days: [] }],
    ["missing scope", { ...dto(), scope: undefined }],
  ])("malformed body (%s) is internal", async (_n, body) => {
    const api = apiWith(() => jsonRes(body));
    expect(await api.get({ range: 30, roomId: null })).toEqual({ ok: false, code: "internal" });
  });
});
