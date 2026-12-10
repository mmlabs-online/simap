import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createKudosApi } from "./kudos-api";

type Call = [string, RequestInit | undefined];
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createKudosApi(fetcher), calls };
}

const BUDGET = {
  weeklyBudget: 3,
  used: 1,
  remaining: 2,
  points: 5,
  weekStart: "2026-12-07",
  resetsAt: "2026-12-13T17:00:00.000Z",
};
const ITEM = {
  id: "r1",
  to: { id: "m2", displayName: "Lan" },
  reason: "Thanks",
  points: 5,
  createdAt: "2026-12-10T03:00:00.000Z",
};
const INPUT = { memberId: "m2", reason: "Thanks", requestId: "r1" };

describe("createKudosApi", () => {
  it("viewer reads member.id, null for no member row, internal when malformed", async () => {
    expect(await fake(() => jsonRes({ member: { id: "m1" } })).api.viewer()).toMatchObject({
      ok: true,
      value: "m1",
    });
    expect(await fake(() => jsonRes({ member: null })).api.viewer()).toMatchObject({
      ok: true,
      value: null,
    });
    expect(await fake(() => jsonRes({ member: { id: 3 } })).api.viewer()).toMatchObject({
      ok: false,
      code: "internal",
    });
  });

  it("budget parses the DTO and rejects a malformed body", async () => {
    const a = fake(() => jsonRes(BUDGET));
    expect(await a.api.budget()).toMatchObject({ ok: true, value: BUDGET });
    expect(a.calls[0][0]).toBe("/api/kudos/budget");
    expect(await fake(() => jsonRes({ remaining: 1 })).api.budget()).toMatchObject({
      ok: false,
      code: "internal",
    });
  });

  it("send posts exactly {memberId, reason, requestId}; 201 and 200 are ok", async () => {
    for (const status of [201, 200]) {
      const a = fake(() => jsonRes({ kudos: ITEM, budget: BUDGET }, status));
      const r = await a.api.send({ ...INPUT, extra: 1 } as typeof INPUT);
      expect(r).toMatchObject({ ok: true, status });
      expect(a.calls[0][0]).toBe("/api/kudos");
      const init = a.calls[0][1]!;
      expect(init.method).toBe("POST");
      expect((init.headers as Record<string, string>)["content-type"]).toBe("application/json");
      expect(JSON.parse(init.body as string)).toEqual(INPUT);
    }
  });

  it("copies cap and remaining from kudos refusals", async () => {
    const b = fake(() => jsonRes({ error: { code: "kudos_budget", cap: 3, remaining: 0 } }, 422));
    expect(await b.api.send(INPUT)).toEqual({
      ok: false,
      code: "kudos_budget",
      status: 422,
      cap: 3,
      remaining: 0,
    });
    const p = fake(() => jsonRes({ error: { code: "kudos_pair_limit", cap: 2 } }, 422));
    expect(await p.api.send(INPUT)).toMatchObject({ code: "kudos_pair_limit", cap: 2 });
  });

  it("a network throw is unavailable with no status; signed_out is unauthenticated", async () => {
    const n = fake(() => {
      throw new TypeError("net");
    });
    expect(await n.api.send(INPUT)).toEqual({ ok: false, code: "unavailable", status: null });
    const s = fake(() => {
      throw new ApiAccessError("signed_out");
    });
    expect(await s.api.send(INPUT)).toMatchObject({ code: "unauthenticated", status: null });
  });

  it("sent builds the limit and the encoded cursor", async () => {
    const a = fake(() => jsonRes({ items: [ITEM], nextCursor: null }));
    await a.api.sent();
    await a.api.sent("c/1 x");
    expect(a.calls.map((c) => c[0])).toEqual([
      "/api/kudos/sent?limit=20",
      "/api/kudos/sent?limit=20&before=c%2F1%20x",
    ]);
  });
});
