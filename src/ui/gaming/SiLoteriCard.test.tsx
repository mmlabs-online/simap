import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MyResultDto } from "@/lib/lottery/types";
import { draw, lotteryState, myResult } from "./lottery-fixtures";
import { SiLoteriCardView } from "./SiLoteriCard";

const NOW = Date.parse("2026-12-15T08:00:00Z");
const render = (over = {}) =>
  renderToStaticMarkup(<SiLoteriCardView state={lotteryState(over)} serverMs={NOW} />);
const mine = (i: number, prize: number): MyResultDto => ({
  drawId: `d${i}`,
  drawNo: i,
  drawAt: "2026-12-15T05:00:00Z",
  number: "007",
  myTickets: [{ number: "007", won: prize > 0 }],
  prize,
});

describe("SiLoteriCardView", () => {
  it("renders jackpot, countdown, my tickets, fun line", () => {
    const html = render({ selling: draw({ myTickets: ["007", "120"] }) });
    expect(html).toContain("Jackpot");
    expect(html).toContain("Draws in");
    expect(html).toContain("007");
    expect(html).toContain("120");
    expect(html).toContain("Just for fun. Cookies have no cash value.");
  });

  it("hidden when off and no tickets", () => {
    expect(render({ enabled: false })).toBe("");
  });

  it("shown when off with tickets in a pending draw", () => {
    const html = render({ enabled: false, selling: draw({ myTickets: ["007"] }) });
    expect(html).toContain("No new tickets. Draw #12 still settles at");
    expect(html).not.toContain("Draws in");
    expect(html).toContain("007");
  });

  it("has no Buy control", () => {
    const html = render({ selling: draw({ myTickets: ["007"] }) });
    expect(html).not.toMatch(/<input/);
    expect(html).not.toContain("Random");
    expect(html).not.toMatch(/>Buy</);
    const src = readFileSync(`${__dirname}/SiLoteriCard.tsx`, "utf8");
    expect(src).not.toMatch(/LotteryBuyForm|LotteryBuySheet|useLotteryBuy/);
  });

  it("kiosk link shown with room href; hidden for kiosk null and kioskClosed", () => {
    expect(render()).toContain('href="/checkin?room=R1"');
    expect(render({ kiosk: null })).not.toContain("Go to the kiosk");
    expect(render({ kioskClosed: true })).not.toContain("Go to the kiosk");
  });

  it("my results: winning tickets first, matched digits filled, Jackpot / 2 digits tags, sr outcome text", () => {
    const row: MyResultDto = {
      ...mine(1, 200),
      number: "044",
      matchRule: "any_order",
      myTickets: [
        { number: "125", won: false, result: "lost" },
        { number: "014", won: false, result: "won_2", digitsMatched: 2 },
        { number: "404", won: true, result: "won", digitsMatched: 3 },
      ],
    };
    const html = render({ myResults: [row] });
    const order = ["4 0 4, jackpot", "0 1 4, 2 digits", "1 2 5"].map((t) => html.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain(">Jackpot<");
    expect(html).toContain(">2 digits<");
    // 404 marks 3 digits, 014 marks 0 and 4, 125 none.
    expect(html.match(/font-bold underline/g)).toHaveLength(5);
  });

  it("my results: 3 rows, Show all button with aria-expanded, won/lost text", () => {
    const html = render({ myResults: [mine(1, 450), mine(2, 0), mine(3, 0), mine(4, 0)] });
    expect(html.match(/Winning number 007/g)).toHaveLength(3);
    expect(html).toContain("You won");
    expect(html).toContain("No winning ticket");
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Show all \(1 more\)/);
    expect(render({ myResults: [mine(1, 0)] })).not.toContain("<button");
  });

  it("labelled section, countdown aria-hidden with sr-only line", () => {
    const html = render();
    expect(html).toMatch(/<section[^>]*>/);
    expect(html).toContain("<h2");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('class="sr-only"');
  });
});

describe("SiLoteriCardView D219", () => {
  it("card shows the same rule line; missing matchRule reads as exact", () => {
    expect(render({ selling: draw({ matchRule: "any_order", twoDigitPrize: 100 }) })).toContain(
      "Match all 3 digits in any order: share the jackpot. Match 2: +100 cookies.",
    );
    expect(render()).toContain("This draw: exact order");
  });

  it("my results: sorted badged tickets, matched digits marked, prize split line", () => {
    const html = render({ myResults: [myResult()] });
    expect(html).toContain("1 5 8, jackpot");
    expect(html).toContain(">Jackpot<");
    expect(html).toContain(">2 digits<");
    expect(html).toContain('<span class="font-bold underline">1</span>');
    expect(html).toContain("You won 1,234 cookies (jackpot 934 + 2 digits × 3 tickets 300)");
    expect(html).not.toContain("Exact order");
  });

  it("an exact row is labelled and an older row without result falls back on won", () => {
    const old = myResult({
      matchRule: "exact",
      number: "472",
      prize: 450,
      jackpotShare: undefined,
      twoDigitCount: undefined,
      twoDigitPrize: undefined,
      myTickets: [{ number: "472", won: true }],
    });
    const html = render({ myResults: [old] });
    expect(html).toContain("Exact order");
    expect(html).toContain(">Jackpot<");
    expect(html).toContain("You won 450 cookies");
  });
});
