import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MyResultDto } from "@/lib/lottery/types";
import { draw, lotteryState } from "./lottery-fixtures";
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

  it("my results: 3 rows, Show all button with aria-expanded, won/lost text", () => {
    const html = render({ myResults: [mine(1, 450), mine(2, 0), mine(3, 0), mine(4, 0)] });
    expect(html.match(/<li/g)).toHaveLength(3);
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
