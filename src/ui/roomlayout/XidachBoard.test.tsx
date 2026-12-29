import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { xidachScene } from "@/lib/xidach/scene";
import { roundViewFor, type RoundRecord } from "@/lib/xidach/view";
import { xidachResultsSaid, xidachResultsSummary, xidachStateLine } from "../copy/xidach";
import * as fx from "../xidach/xidach-fixtures";
import { XidachBoard } from "./XidachBoard";

const NOW = Date.parse(fx.FIXTURE_NOW);
const scene = (record: RoundRecord) =>
  xidachScene({ ...fx.roomStateFixture, round: roundViewFor("nobody", record, NOW) }, NOW)!;
const text = (record: RoundRecord) =>
  renderToStaticMarkup(
    <XidachBoard
      scene={scene(record)}
      at={{ x: 0, y: 0, w: 200, h: 36 }}
      clock={{ serverMs: NOW, atPerf: performance.now() }}
    />,
  )
    .replaceAll("<!-- -->", "")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&#x27;", "'");

describe("XidachBoard", () => {
  it("shows each phase in two lines", () => {
    expect(text(fx.recordFixture(fx.TWO_BETS))).toBe(
      "Lan is banker · bets 5-202 of 6 joined · 45 s",
    );
    expect(text(fx.dealtFixture())).toBe("Lan is bankerPlayers drawing · 32 s");
    expect(text(fx.dealtFixture({ status: "banker", left: 21 }))).toBe(
      "Lan is bankerBanker drawing · 21 s",
    );
    expect(text(fx.dealtFixture({ status: "finished", players: 6 }))).toBe(
      "Lan · 18 pointsWon: Bình, Đặng Thị Phương Thảo",
    );
  });

  it("drops the word before the range when it is very long, and keeps the name apart", () => {
    const long = fx.recordFixture([], {
      minBet: 500_000,
      maxBet: 500_000_000,
      banker: { ...fx.THAO, cardCount: 0, cards: null },
    });
    expect(text(long)).toContain("Đặng Thị Phương Thảo · bets 500,000-500,000,000");
  });

  it("is hidden from a screen reader, which gets the state line", () => {
    const html = renderToStaticMarkup(
      <XidachBoard
        scene={scene(fx.dealtFixture())}
        at={{ x: 0, y: 0, w: 200, h: 36 }}
        clock={{ serverMs: NOW, atPerf: 0 }}
      />,
    );
    expect(html).toMatch(/^<div aria-hidden="true"/);
  });

  it("says the table in words, with counts and then results", () => {
    expect(xidachStateLine(scene(fx.recordFixture(fx.TWO_BETS)))).toBe(
      "Xì dách table. Lan is banker. Bets 5 to 20. 1: Bình. 2: Đặng Thị Phương Thảo.",
    );
    expect(xidachStateLine(scene(fx.dealtFixture()))).toBe(
      "Xì dách table. Lan is banker, 2 cards. 1: Minh, 2 cards. Players are drawing.",
    );
    expect(xidachStateLine(scene(fx.dealtFixture({ status: "finished" })))).toBe(
      "Xì dách table. Lan is banker, 18 points. 1: Minh, 18 points, Tie.",
    );
  });

  it("sums up the results", () => {
    const of = (...results: ("win" | "lose" | "tie")[]) =>
      results.map((result, i) => ({ name: `P${i + 1}`, result }));
    expect(xidachResultsSummary(of("win", "win", "win", "lose"))).toEqual({
      text: "Won: P1, P2",
      more: " (+1)",
    });
    expect(xidachResultsSummary(of("lose", "lose")).text).toBe("Banker beats everyone");
    expect(xidachResultsSummary(of("tie", "tie")).text).toBe("All tied");
    expect(xidachResultsSummary(of("tie", "lose")).text).toBe("Nobody won");
    expect(xidachResultsSaid(of("win", "lose", "win"))).toBe("Results: P1 and P3 won.");
    expect(xidachResultsSaid(of("tie"))).toBe("Results: All tied.");
  });
});
