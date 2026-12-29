import { describe, expect, it } from "vitest";
import { playTugBot, TUG_BOTS } from "@/lib/tug/bots";
import { tugReplay } from "@/lib/tug/match";
import { TUG_OPPONENTS, TUG_RULES_VERSION, type TugOpponentId } from "@/lib/tug/rules";

const SEEDS = 1000;

type BotKey = keyof typeof TUG_BOTS;

/** Wins out of 1000, every bot against every opponent. */
function simulate(): Record<BotKey, Record<TugOpponentId, number>> {
  const table = {} as Record<BotKey, Record<TugOpponentId, number>>;
  for (const key of Object.keys(TUG_BOTS) as BotKey[]) {
    table[key] = {} as Record<TugOpponentId, number>;
    for (const { id } of TUG_OPPONENTS) {
      let wins = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const setup = { version: TUG_RULES_VERSION, opponent: id, seed };
        if (playTugBot(TUG_BOTS[key], setup).winner === "member") wins++;
      }
      table[key][id] = wins;
    }
  }
  return table;
}

describe("tug balance", () => {
  const table = simulate();
  const ids = TUG_OPPONENTS.map((o) => o.id);
  const all = (n: number) => Object.fromEntries(ids.map((id) => [id, n]));

  it("prints the table", () => {
    const rows = (Object.keys(TUG_BOTS) as BotKey[]).map(
      (key) => `| ${TUG_BOTS[key].name} | ${ids.map((id) => table[key][id]).join(" | ")} |`,
    );
    console.log(
      [
        `| wins of ${SEEDS} | ${ids.join(" | ")} |`,
        `|---|${"---|".repeat(ids.length)}`,
        ...rows,
      ].join("\n"),
    );
  });

  it("6 taps a second with the right reactions beats every opponent", () => {
    expect(table.react6).toEqual(all(SEEDS));
  });

  it("Hold to play with the right reactions beats every opponent", () => {
    expect(table.hold).toEqual(all(SEEDS));
  });

  it("4 taps a second beats the cat", () => {
    expect(table.tap4.cat).toBe(SEEDS);
  });

  it("fast tapping without bracing loses to the buffalo and the dragon", () => {
    for (const row of [table.tap10, table.tap20]) {
      expect(row.buffalo).toBe(0);
      expect(row.dragon).toBe(0);
    }
  });

  it("doing nothing, or only bracing, loses to everyone", () => {
    expect(table.idle).toEqual(all(0));
    expect(table.braceAlways).toEqual(all(0));
  });

  it("a bot's recorded input replays to the same result", () => {
    for (const bot of Object.values(TUG_BOTS)) {
      for (const { id } of TUG_OPPONENTS) {
        const setup = { version: TUG_RULES_VERSION, opponent: id, seed: 7 };
        const played = playTugBot(bot, setup);
        expect(tugReplay({ ...setup, mode: bot.mode, input: played.input })).toMatchObject({
          ok: true,
          winner: played.winner,
          endTick: played.endTick,
        });
      }
    }
  });
});
