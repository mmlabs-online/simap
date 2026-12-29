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
    expect(await failed.result("demo-1", { hold: false, input: [] })).toMatchObject({ ok: false });
  });
});
