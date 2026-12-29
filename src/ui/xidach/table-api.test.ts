import { describe, expect, it } from "vitest";
import { ApiAccessError } from "@/lib/api/fetch";
import { createXidachApi } from "./table-api";
import { myStateFixture, roomStateFixture, viewFixture, FIXTURE_NOW } from "./xidach-fixtures";

const answer = { serverNow: FIXTURE_NOW, round: viewFixture("m-lan") };

function api(body: unknown, init: ResponseInit = { status: 200 }) {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const a = createXidachApi(
    async (path, o = {}) => {
      calls.push({ path, method: o.method, ...(o.body ? { body: JSON.parse(`${o.body}`) } : {}) });
      return new Response(JSON.stringify(body), init);
    },
    () => 0,
  );
  return { a, calls };
}

describe("xì dách api", () => {
  it("sends the endpoints' paths and exact bodies", async () => {
    const { a, calls } = api(answer);
    await a.open({ requestId: "q", roomId: "room", minBet: 1, maxBet: 10, bank: 60 });
    await a.bet("r 1", { requestId: "q2", bet: 5 });
    await a.cancel("r1");
    await a.deal("r1");
    await a.draw("r1", 3);
    await a.stand("r1");
    await a.room("room 1");
    await a.mine();
    expect(calls).toEqual([
      {
        path: "/api/xidach/rounds",
        method: "POST",
        body: { requestId: "q", roomId: "room", minBet: 1, maxBet: 10, bank: 60 },
      },
      { path: "/api/xidach/rounds/r%201/bets", method: "POST", body: { requestId: "q2", bet: 5 } },
      { path: "/api/xidach/rounds/r1/cancel", method: "POST" },
      { path: "/api/xidach/rounds/r1/deal", method: "POST" },
      { path: "/api/xidach/rounds/r1/draw", method: "POST", body: { cardCount: 3 } },
      { path: "/api/xidach/rounds/r1/stand", method: "POST" },
      { path: "/api/xidach?roomId=room%201", method: "GET" },
      { path: "/api/xidach/me", method: "GET" },
    ]);
  });

  it("accepts the answers the server makes", async () => {
    expect((await api(answer).a.deal("r")).ok).toBe(true);
    expect((await api(roomStateFixture).a.room("r")).ok).toBe(true);
    expect((await api({ ...roomStateFixture, round: viewFixture("x") }).a.room("r")).ok).toBe(true);
    expect((await api({ ...myStateFixture, last: viewFixture("m-lan") }).a.mine()).ok).toBe(true);
  });

  it("refuses a wrong shape, the optional keys included", async () => {
    const bad = async (body: unknown) => expect((await api(body).a.deal("r")).ok).toBe(false);
    const r = viewFixture("m-lan");
    await bad({ serverNow: FIXTURE_NOW });
    await bad({ ...answer, round: { ...r, betCap: "1" } });
    await bad({ ...answer, round: { ...r, handEnded: null } });
    await bad({ ...answer, round: { ...r, banker: { ...r.banker, bank: null } } });
    // An own answer is never a spectator's.
    await bad({ ...answer, round: viewFixture("x") });
    expect((await api({ ...myStateFixture, last: {} }).a.mine()).ok).toBe(false);
  });

  it("carries the code, `cap` and `Retry-After` of a refusal", async () => {
    expect(
      await api({ error: { code: "bank_limit", cap: 4 } }, { status: 422 }).a.deal("r"),
    ).toEqual({ ok: false, code: "bank_limit", status: 422, cap: 4 });
    const busy = { status: 503, headers: { "Retry-After": "1" } };
    expect(await api({ error: { code: "unavailable" } }, busy).a.deal("r")).toEqual({
      ok: false,
      code: "unavailable",
      status: 503,
      retryAfterS: 1,
    });
  });

  it("never throws on a network or access error", async () => {
    const thrown = async (e: Error) =>
      createXidachApi(
        async () => {
          throw e;
        },
        () => 0,
      ).mine();
    expect(await thrown(new Error("offline"))).toEqual({
      ok: false,
      code: "unavailable",
      status: null,
    });
    expect(await thrown(new ApiAccessError("signed_out"))).toEqual({
      ok: false,
      code: "unauthenticated",
      status: null,
    });
  });
});
