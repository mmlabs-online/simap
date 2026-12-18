import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PointsTabView, type PointsTabViewProps } from "./PointsTabView";

const noop = () => {};
const base: PointsTabViewProps = {
  status: "ready",
  balance: { month: "2026-12", spend: 120, earnedThisMonth: 45, earnedAllTime: 300 },
  errorCode: null,
  onRetry: noop,
  history: {
    items: [],
    status: "ready",
    errorCode: null,
    hasMore: false,
    loadingMore: false,
    onLoadMore: noop,
    onRetry: noop,
    emptyText: "No points yet.",
    liveText: "",
  },
};
const render = (p: Partial<PointsTabViewProps> = {}) =>
  renderToStaticMarkup(<PointsTabView {...base} {...p} />);

describe("PointsTabView", () => {
  it("renders the crossOrg slot when given", () => {
    expect(render({ crossOrg: <p>slot-here</p> })).toContain("slot-here");
    expect(render()).not.toContain("slot-here");
  });

  it("renders the lottery slot when given", () => {
    const html = render({ lottery: <p>lottery-slot</p> });
    expect(html.indexOf("lottery-slot")).toBeGreaterThan(
      html.indexOf("Richest and top of the week"),
    );
    expect(html.indexOf("lottery-slot")).toBeLessThan(html.indexOf("History"));
    expect(render()).not.toContain("lottery-slot");
  });

  it("ready: card with spend, earned this month and the exact line; no rank, no all-time", () => {
    const html = render();
    expect(html).toContain("<dl");
    expect(html).toContain(">Cookies</h2>");
    expect(html).toContain("Cookies to spend");
    expect(html).toContain("120");
    expect(html).toContain("Cookies earned this month");
    expect(html).toContain("Dec 2026");
    expect(html).toContain("Cookies are for fun and are never used to evaluate your work");
    expect(html.slice(html.indexOf("<dl"), html.indexOf("</dl>"))).not.toMatch(/rank/i);
    expect(html).not.toContain("300");
  });

  it("member cookie card shows the browser note and two 2x icons", () => {
    const html = render();
    // Two in the cookie card, one on the Cookie rules shortcut card.
    expect(html.match(/<img[^>]*src="\/sprites\/cookie\.png"[^>]*width="32"/g)).toHaveLength(3);
    expect(html).toContain("simap cookies are rewards from your team, not browser cookies.");
  });

  it("a negative spend balance shows U+2212", () => {
    expect(render({ balance: { ...base.balance!, spend: -15 } })).toContain("−15");
  });

  it("loading is an aria-busy skeleton", () => {
    expect(render({ status: "loading", balance: null })).toContain('aria-busy="true"');
  });

  it("error shows an alert and Try again", () => {
    const html = render({ status: "error", balance: null, errorCode: "unavailable" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });

  it("the history header says (UTC+7) once", () => {
    expect(render().match(/\(UTC\+7\)/g)).toHaveLength(1);
  });

  it("shows the two shortcut cards", () => {
    const html = render();
    expect(html).toContain('href="/missions/ranking"');
    expect(html).toContain('href="/missions/rules"');
    expect(html).toContain("Richest and top of the week");
  });
});

describe("PointsTabView sent slot", () => {
  it("renders the sent slot after the History card", () => {
    const html = render({ sent: <p>sent-slot</p> });
    expect(html.indexOf("sent-slot")).toBeGreaterThan(html.indexOf("History"));
    expect(render()).not.toContain("sent-slot");
  });
});
