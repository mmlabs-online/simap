import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DrawPhase } from "@/lib/lottery/panel";
import { draw } from "./lottery-fixtures";
import { PanelHero, TicketBalls } from "./LotteryPanelParts";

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
