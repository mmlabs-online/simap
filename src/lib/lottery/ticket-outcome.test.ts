import { describe, expect, it } from "vitest";
import { matchedMask, prizeParts, ruleOf, sortByOutcome, ticketOutcome } from "./ticket-outcome";
import type { MyResultDto } from "./types";

const t = (number: string, won: boolean, result?: "won" | "won_2" | "lost") => ({
  number,
  won,
  ...(result ? { result } : {}),
});

describe("ticket outcome helpers", () => {
  it("ruleOf: missing rule reads as exact", () => {
    expect(ruleOf({})).toBe("exact");
    expect(ruleOf({ matchRule: "any_order" })).toBe("any_order");
  });

  it("ticketOutcome falls back on won when result is missing", () => {
    expect(ticketOutcome(t("111", true))).toBe("won");
    expect(ticketOutcome(t("111", false))).toBe("lost");
    expect(ticketOutcome(t("111", false, "won_2"))).toBe("won_2");
  });

  it("sortByOutcome: won, won_2, lost, then ascending number; no mutation", () => {
    const input = [
      t("300", false, "lost"),
      t("200", false, "won_2"),
      t("900", true),
      t("100", false, "lost"),
    ];
    expect(sortByOutcome(input).map((x) => x.number)).toEqual(["900", "200", "100", "300"]);
    expect(input[0]!.number).toBe("300");
  });

  it("matchedMask: multiset on any_order, all or none on exact", () => {
    expect(matchedMask(t("155", false, "won_2"), "115", "any_order")).toEqual([true, true, false]);
    expect(matchedMask(t("158", true), "581", "any_order")).toEqual([true, true, true]);
    expect(matchedMask(t("007", false), "123", "any_order")).toEqual([false, false, false]);
    expect(matchedMask(t("472", true), "472", "exact")).toEqual([true, true, true]);
    expect(matchedMask(t("472", false), "473", "exact")).toEqual([false, false, false]);
  });

  it("prizeParts with and without jackpotShare", () => {
    const r = {
      prize: 1534,
      myTickets: [],
      twoDigitCount: 3,
      twoDigitPrize: 100,
      jackpotShare: 1234,
    } as unknown as MyResultDto;
    expect(prizeParts(r)).toEqual({ jackpot: 1234, twoDigitCount: 3, twoDigitAmount: 300 });
    const { jackpotShare: _j, ...noShare } = r;
    expect(prizeParts(noShare as MyResultDto)).toEqual({
      jackpot: 1234,
      twoDigitCount: 3,
      twoDigitAmount: 300,
    });
    expect(prizeParts({ prize: 500, myTickets: [] } as unknown as MyResultDto)).toEqual({
      jackpot: 500,
      twoDigitCount: 0,
      twoDigitAmount: 0,
    });
  });
});
