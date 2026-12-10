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

  it("ready: card with spend, earned this month and the exact line; no rank, no all-time", () => {
    const html = render();
    expect(html).toContain("<dl");
    expect(html).toContain("Spend balance");
    expect(html).toContain("120");
    expect(html).toContain("Earned this month");
    expect(html).toContain("Dec 2026");
    expect(html).toContain("Points are for fun and are never used to evaluate your work");
    expect(html.slice(html.indexOf("<dl"), html.indexOf("</dl>"))).not.toMatch(/rank/i);
    expect(html).not.toContain("300");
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

  it("links to the ranking", () => {
    expect(render()).toContain('href="/missions/ranking"');
  });
});

describe("PointsTabView sent slot", () => {
  it("renders the sent slot after the History card", () => {
    const html = render({ sent: <p>sent-slot</p> });
    expect(html.indexOf("sent-slot")).toBeGreaterThan(html.indexOf("History"));
    expect(render()).not.toContain("sent-slot");
  });
});
