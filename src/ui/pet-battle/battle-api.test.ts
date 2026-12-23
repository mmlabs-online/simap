import { describe, expect, it, vi } from "vitest";
import { createBattleApi } from "./battle-api";
import * as fx from "./battle-fixtures";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const answer = { serverNow: fx.FIXTURE_NOW, battle: fx.waitingFixture };

const setup = (body: unknown = answer, status = 200) => {
  const fetcher = vi.fn(async (_path: string, _init?: RequestInit) => json(body, status));
  return { api: createBattleApi(fetcher, () => 1), fetcher };
};
const sent = (fetcher: ReturnType<typeof setup>["fetcher"]) =>
  fetcher.mock.calls.map(([path, init]) => [init?.method, path, init?.body]);

describe("battle api", () => {
  it("sends the paths and exact bodies", async () => {
    const { api, fetcher } = setup();
    await api.room("r1");
    await api.mine();
    await api.one("m1");
    await api.open({ requestId: "q", roomId: "r1", stake: 5 });
    await api.accept("m1", "q");
    await api.cancel("m1");
    await api.move("m1", 2, "guard");
    await api.giveUp("m1");
    expect(sent(fetcher)).toEqual([
      ["GET", "/api/pet-battles?roomId=r1", undefined],
      ["GET", "/api/pet-battles/me", undefined],
      ["GET", "/api/pet-battles/m1", undefined],
      ["POST", "/api/pet-battles", '{"requestId":"q","roomId":"r1","stake":5}'],
      ["POST", "/api/pet-battles/m1/accept", '{"requestId":"q"}'],
      ["POST", "/api/pet-battles/m1/cancel", undefined],
      ["POST", "/api/pet-battles/m1/moves", '{"round":2,"move":"guard"}'],
      ["POST", "/api/pet-battles/m1/give-up", undefined],
    ]);
  });

  it("reads each answer with its times", async () => {
    const room = { ...fx.roomStateFixture, battle: fx.spectatorOpenFixture };
    expect(await setup(room).api.room("r")).toMatchObject({ ok: true, value: { value: room } });
    expect(await setup(fx.myStateFixture).api.mine()).toMatchObject({ ok: true });
    expect(await setup().api.cancel("m")).toEqual({
      ok: true,
      value: { value: answer, sentAtPerf: 1, receivedAtPerf: 1 },
    });
  });

  it("a bad shape is internal", async () => {
    const bad = { ok: false, code: "internal", status: 200 };
    expect(await setup({}).api.mine()).toEqual(bad);
    expect(await setup({}).api.room("r")).toEqual(bad);
    expect(await setup({ ...answer, battle: fx.spectatorOpenFixture }).api.one("m")).toEqual(bad);
  });

  it("reads cap and remaining of a refusal", async () => {
    const stake = setup({ error: { code: "stake_limit", cap: 20 } }, 422);
    expect(await stake.api.accept("m", "q")).toEqual({
      ok: false,
      code: "stake_limit",
      status: 422,
      cap: 20,
    });
    const daily = setup({ error: { code: "daily_stake_limit", remaining: 0 } }, 422);
    expect(await daily.api.accept("m", "q")).toMatchObject({ remaining: 0 });
  });

  it("reads Retry-After", async () => {
    const limited = async (headers: Record<string, string>) =>
      createBattleApi(
        async () =>
          new Response(JSON.stringify({ error: { code: "too_many_challenges" } }), {
            status: 429,
            headers,
          }),
      ).open({ requestId: "q", roomId: "r1", stake: 5 });
    const failure = { ok: false, code: "too_many_challenges", status: 429 };
    expect(await limited({ "Retry-After": "240" })).toEqual({ ...failure, retryAfterS: 240 });
    expect(await limited({})).toEqual(failure);
    expect(await limited({ "Retry-After": "soon" })).toEqual(failure);
  });

  it("a network error has a null status", async () => {
    const api = createBattleApi(async () => {
      throw new TypeError("offline");
    });
    expect(await api.mine()).toEqual({ ok: false, code: "unavailable", status: null });
  });

  it("the page-hide cancel is kept alive", async () => {
    const { api, fetcher } = setup();
    await api.cancel("m", { keepalive: true });
    await api.cancel("m");
    expect(fetcher.mock.calls[0]![1]?.keepalive).toBe(true);
    expect(fetcher.mock.calls[1]![1]?.keepalive).toBeUndefined();
  });
});
