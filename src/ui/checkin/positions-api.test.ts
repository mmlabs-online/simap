import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createPositionsApi } from "./positions-api";

type Call = [string, RequestInit | undefined];

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createPositionsApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

describe("positions-api", () => {
  it("read GETs the room's positions and parses the DTO; a malformed body is internal", async () => {
    const body = {
      roomId: "r1",
      workDate: "2026-12-07",
      layoutVersion: 1,
      positions: [{ memberId: "m1", x: 2, y: 3, sit: false }],
    };
    const a = fake(() => jsonRes(body));
    expect(await a.api.read("r1")).toEqual({ ok: true, value: body });
    expect(a.calls[0][0]).toBe("/api/rooms/r1/positions");
    expect(a.calls[0][1]?.method).toBe("GET");
    expect(
      await fake(() => jsonRes({ roomId: "r1", positions: [{ x: 1 }] })).api.read("r1"),
    ).toEqual({ ok: false, code: "internal" });
  });

  it("SIM-298: an ask for any place sends anySpot and returns the stored tile; an ask needs one", async () => {
    const stored = { position: { x: 6, y: 5, sit: true }, layoutVersion: 1 };
    const a = fake(() => jsonRes(stored));
    const move = { kind: "move", x: 4, y: 5, sit: true } as const;
    expect(await a.api.write("r1", { ...move, ask: "any" })).toEqual({
      ok: true,
      value: { x: 6, y: 5 },
    });
    await a.api.write("r1", { ...move, ask: "spot" });
    expect(a.calls.map((c) => JSON.parse(String(c[1]?.body)))).toEqual([
      { x: 4, y: 5, sit: true, anySpot: true },
      { x: 4, y: 5, sit: true },
    ]);
    const bad = fake(() => jsonRes({ position: null, layoutVersion: 1 }));
    expect(await bad.api.write("r1", { ...move, ask: "any" })).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("write sends {x,y,sit} or {reset:true} as a JSON POST", async () => {
    const a = fake(() => jsonRes({ position: null, layoutVersion: 1 }));
    await a.api.write("r1", { kind: "move", x: 4, y: 5, sit: true });
    await a.api.write("r1", { kind: "reset" });
    expect(a.calls[0][0]).toBe("/api/rooms/r1/position");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(a.calls[0][1]?.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(a.calls[0][1]?.body as string)).toEqual({ x: 4, y: 5, sit: true });
    expect(JSON.parse(a.calls[1][1]?.body as string)).toEqual({ reset: true });
  });

  it("429 carries retryAfterS; an error code passes through", async () => {
    const a = fake(() =>
      jsonRes({ error: { code: "too_many_moves" } }, 429, { "retry-after": "3" }),
    );
    expect(await a.api.write("r1", { kind: "reset" })).toEqual({
      ok: false,
      code: "too_many_moves",
      retryAfterS: 3,
    });
    const b = fake(() => jsonRes({ error: { code: "spot_taken" } }, 409));
    expect(await b.api.write("r1", { kind: "reset" })).toEqual({ ok: false, code: "spot_taken" });
  });

  it("ApiAccessError gives its code; a network error is unavailable", async () => {
    const t = (e: unknown) =>
      createPositionsApi((async () => Promise.reject(e)) as unknown as ApiFetch);
    expect(await t(new ApiAccessError("org_required")).read("r1")).toEqual({
      ok: false,
      code: "org_required",
    });
    expect(await t(new Error("x")).read("r1")).toEqual({ ok: false, code: "unavailable" });
  });
});
