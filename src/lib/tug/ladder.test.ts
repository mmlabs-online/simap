import { describe, expect, it } from "vitest";
import { tugLadder } from "@/lib/tug/ladder";
import type { TugOpponentId } from "@/lib/tug/rules";

/** A UTC+7 wall-clock time. 2026-12-28 is a Monday. */
const at = (local: string) => new Date(`${local}+07:00`);
const win = (opponent: TugOpponentId, local: string) => ({ opponent, startedAt: at(local) });
const now = at("2026-12-29T10:00:00");

const onlyCat = {
  cat: "open",
  buffalo: "locked",
  monkey: "locked",
  elephant: "locked",
  dragon: "locked",
};

describe("tugLadder", () => {
  it("opens only the cat without wins", () => {
    expect(tugLadder([], now)).toEqual(onlyCat);
  });

  it("opens the next opponent after each win, and duplicates change nothing", () => {
    const cat = win("cat", "2026-12-28T09:00:00");
    expect(tugLadder([cat, cat], now)).toEqual({ ...onlyCat, cat: "beaten", buffalo: "open" });
    const all = (["cat", "buffalo", "monkey", "elephant", "dragon"] as const).map((id) =>
      win(id, "2026-12-28T09:00:00"),
    );
    expect(tugLadder(all.slice(0, 4), now)).toMatchObject({ elephant: "beaten", dragon: "open" });
    expect(Object.values(tugLadder(all, now))).toEqual(new Array(5).fill("beaten"));
  });

  it("starts the week on Monday 00:00 UTC+7", () => {
    expect(tugLadder([win("cat", "2026-12-27T23:59:59")], now)).toEqual(onlyCat);
    expect(tugLadder([win("cat", "2026-12-28T00:00:00")], now).buffalo).toBe("open");
  });

  it("keeps a win until Sunday 23:59:59 UTC+7", () => {
    const wins = [win("cat", "2026-12-28T00:00:00")];
    expect(tugLadder(wins, at("2027-01-03T23:59:59")).buffalo).toBe("open");
    expect(tugLadder(wins, at("2027-01-04T00:00:00"))).toEqual(onlyCat);
  });
});
