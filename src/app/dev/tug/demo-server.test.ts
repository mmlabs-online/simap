import { describe, expect, it, vi } from "vitest";
import { playTugBot, TUG_BOTS } from "@/lib/tug/bots";
import { TUG_OPPONENTS, TUG_RULES_VERSION } from "@/lib/tug/rules";
import { createDemoTugApi } from "./demo-server";

const start = (opponent: (typeof TUG_OPPONENTS)[number]["id"]) => ({
  requestId: "r",
  roomId: "room",
  x: 0,
  y: 0,
  opponent,
  rulesVersion: TUG_RULES_VERSION,
});

describe("demo server", () => {
  it.each(TUG_OPPONENTS)("a bot's input against $id gets the replay's result", async (o) => {
    const onMatch = vi.fn();
    const api = createDemoTugApi({ latencyMs: 0, random: () => 0.25, onMatch });
    const started = await api.start(start(o.id));
    if (!started.ok) throw new Error("no start");
    const { play } = started.value.value;
    expect(play.seed).toBe(0x40000000);
    const bot = playTugBot(TUG_BOTS.react6, { version: 1, opponent: o.id, seed: play.seed });
    const res = await api.result(play.id, { hold: false, input: bot.input });
    const won = bot.winner === "member";
    expect(res).toMatchObject({
      ok: true,
      value: { value: { play: { status: won ? "won" : "lost", reward: won ? o.reward : 0 } } },
    });
    expect(onMatch).toHaveBeenCalledWith(expect.objectContaining({ input: bot.input }));
  });

  it("pays nothing for the cat that the ladder shows as beaten", async () => {
    const api = createDemoTugApi({ state: "ladder", latencyMs: 0, random: () => 0.25 });
    const started = await api.start(start("cat"));
    if (!started.ok) throw new Error("no start");
    const { play } = started.value.value;
    const bot = playTugBot(TUG_BOTS.react6, { version: 1, opponent: "cat", seed: play.seed });
    expect(bot.winner).toBe("member");
    const res = await api.result(play.id, { hold: false, input: bot.input });
    expect(res).toMatchObject({
      ok: true,
      value: { value: { play: { status: "won", rewardPaid: false } } },
    });
  });

  it("opens all five, and the other states show their sheet", async () => {
    const mine = async (state?: string) => {
      const res = await createDemoTugApi({ state, latencyMs: 0 }).mine();
      if (!res.ok) throw new Error("no state");
      return res.value.value;
    };
    expect((await mine()).opponents.map((o) => o.state)).toEqual(Array(5).fill("open"));
    expect((await mine("ladder")).opponents.map((o) => o.state)).toEqual([
      "beaten",
      "open",
      "locked",
      "locked",
      "locked",
    ]);
    expect((await mine("beaten")).opponents.map((o) => o.state)).toEqual(Array(5).fill("beaten"));
    expect((await mine("poor")).balance).toBeLessThan(50);
    expect((await mine("event")).eventRunning).toBe(true);
    const refused = createDemoTugApi({ state: "refused", latencyMs: 0 });
    expect(await refused.start(start("cat"))).toMatchObject({ ok: false, code: "machine_busy" });
    const failed = createDemoTugApi({ state: "failed", latencyMs: 0 });
    expect(await failed.result("demo-1", { hold: false, input: [] })).toMatchObject({
      code: "play_closed",
      status: 409,
    });
  });

  it("gives the same request id the same play", async () => {
    const api = createDemoTugApi({ latencyMs: 0 });
    const one = await api.start(start("cat"));
    const two = await api.start(start("cat"));
    const other = await api.start({ ...start("cat"), requestId: "r2" });
    if (!one.ok || !two.ok || !other.ok) throw new Error("no start");
    expect(two.value.value.play).toEqual(one.value.value.play);
    expect(other.value.value.play.id).not.toBe(one.value.value.play.id);
  });

  it("loses start and result answers as the connection says, read at every call", async () => {
    let state = "lost-start";
    const api = createDemoTugApi({ state: () => state, latencyMs: 0 });
    expect(await api.start(start("cat"))).toMatchObject({ code: "unavailable", status: null });
    expect(await api.start(start("cat"))).toMatchObject({ ok: true });

    state = "late-start";
    const body = { ...start("cat"), requestId: "late" };
    expect(await api.start(body)).toMatchObject({ ok: false });
    const late = await api.start(body);
    if (!late.ok) throw new Error("no start");
    const { play, serverNow } = late.value.value;
    expect(Date.parse(play.resultUntil) - Date.parse(serverNow)).toBeLessThan(28_000);

    const send = () => api.result(play.id, { hold: false, input: [] });
    state = "no-result";
    expect(await send()).toMatchObject({ status: 503 });
    state = "lost-result";
    expect(await send()).toMatchObject({ status: 503 });
    expect(await send()).toMatchObject({ status: 503 });
    // Too early for a match that just began: the replay answers, no longer the network.
    expect(await send()).not.toMatchObject({ status: 503 });

    state = "outdated";
    expect(await api.start(start("cat"))).toMatchObject({ code: "tug_rules_changed" });
  });

  it("is busy on the first read only", async () => {
    const api = createDemoTugApi({ state: "busy", latencyMs: 0 });
    const read = async () => {
      const res = await api.mine();
      if (!res.ok) throw new Error("no state");
      return res.value.value.busyUntil;
    };
    expect(await read()).not.toBeNull();
    expect(await read()).toBeNull();
  });
});
