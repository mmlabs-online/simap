import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DrawPhase } from "@/lib/lottery/panel";
import { draw } from "./lottery-fixtures";
import { PanelHero, SettledTicketBalls, TicketBalls } from "./LotteryPanelParts";
import { myResult } from "./lottery-fixtures";

const NOW = Date.parse("2026-12-15T08:00:00Z");
const hero = (phase: DrawPhase | null, ms = NOW) =>
  renderToStaticMarkup(<PanelHero draw={draw()} serverMs={ms} phase={phase} />);

describe("PanelHero", () => {
  it("open: draw pill with countdown and price", () => {
    const out = hero("selling");
    expect(out).toContain("Draw #12");
    expect(out).toContain("16:00 (UTC+7)");
    expect(out).toContain("Draws in 1:00:00");
    expect(out).toContain("Ticket price: 5 cookies");
  });

  it("sales closed and drawing phases", () => {
    expect(hero("salesClosed", Date.parse("2026-12-15T08:59:30Z"))).toContain("Sales closed · ");
    expect(hero("drawing", Date.parse("2026-12-15T09:00:01Z"))).toContain("Drawing…");
  });

  it("no phase: jackpot only, no pill and no price", () => {
    const out = hero(null);
    expect(out).toContain("1,200 cookies");
    expect(out).not.toContain("Ticket price");
    expect(out).not.toContain("Draws in");
  });
});

describe("TicketBalls", () => {
  it("keeps leading zeros and groups per draw", () => {
    const out = renderToStaticMarkup(
      <TicketBalls groups={[{ kind: "selling", drawNo: 12, numbers: ["007", "472"] }]} />,
    );
    expect(out).toContain(">007<");
    expect(out).toContain(">472<");
  });

  it("no chips when empty", () => {
    const out = renderToStaticMarkup(<TicketBalls groups={[]} />);
    expect(out).not.toContain("<ul");
  });
});

describe("PanelHero rule line", () => {
  const rule = (d: Parameters<typeof draw>[0]) =>
    renderToStaticMarkup(<PanelHero draw={draw(d)} serverMs={NOW} phase="selling" />);
  it("PanelHero shows the rule line of the headline draw; exact draw reads 'This draw: exact order'", () => {
    expect(rule({ matchRule: "any_order", twoDigitPrize: 100 })).toContain(
      "Match all 3 digits in any order: share the jackpot. Match 2: +100 cookies.",
    );
    const noPrize = rule({ matchRule: "any_order", twoDigitPrize: 0 });
    expect(noPrize).toContain("Match all 3 digits in any order: share the jackpot.");
    expect(noPrize).not.toContain("Match 2");
    expect(rule({ matchRule: "exact" })).toContain("This draw: exact order");
    expect(rule({})).toContain("This draw: exact order");
  });
});

describe("SettledTicketBalls", () => {
  const mine = myResult();
  const out = renderToStaticMarkup(
    <SettledTicketBalls tickets={mine.myTickets} drawn={mine.number} rule="any_order" />,
  );
  it("sorts jackpot, 2 digits, then the rest, with text badges and sr labels", () => {
    expect(out.indexOf("1 5 8, jackpot")).toBeLessThan(out.indexOf("0 1 5, 2 digits"));
    expect(out.indexOf("1 5 9, 2 digits")).toBeLessThan(out.indexOf('aria-label="0 0 7"'));
    expect(out.match(/>Jackpot</g)).toHaveLength(1);
    expect(out.match(/>2 digits</g)).toHaveLength(2);
  });
  it("marks matched digits bold and underlined", () => {
    // 159 against 158: the 1 and the 5 match, the 9 does not.
    expect(out).toContain('<span class="font-bold underline">1</span>');
    expect(out).toContain('<span class="font-normal">9</span>');
  });
});
