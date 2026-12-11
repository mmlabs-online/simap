import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SentKudosItem } from "@/lib/points/kudos";
import { SentKudosView, type SentKudosViewProps } from "./SentKudosList";

const noop = () => {};
const item = (o: Partial<SentKudosItem> = {}): SentKudosItem => ({
  id: "r1",
  to: { id: "m2", displayName: "Lan" },
  reason: "Great help",
  points: 5,
  createdAt: "2026-12-31T17:00:00Z",
  ...o,
});
const base: SentKudosViewProps = {
  items: [item()],
  status: "ready",
  errorCode: null,
  hasMore: false,
  loadingMore: false,
  onLoadMore: noop,
  onRetry: noop,
};
const render = (p: Partial<SentKudosViewProps> = {}) =>
  renderToStaticMarkup(<SentKudosView {...base} {...p} />);

describe("SentKudosView", () => {
  it("heading, rows with To, reason and the UTC+7 date, no amount", () => {
    const html = render();
    expect(html).toContain("Cookies you sent (UTC+7)");
    expect(html).toContain("To Lan");
    expect(html).toContain("Great help");
    expect(html).toContain('<time dateTime="2026-12-31T17:00:00Z">2027-01-01</time>');
    expect(html).not.toContain("+5");
  });
  it("a null name reads as a former member", () => {
    expect(render({ items: [item({ to: { id: "m2", displayName: null } })] })).toContain(
      "To a former member",
    );
  });
  it("empty text", () => {
    expect(render({ items: [] })).toContain("You have not sent any cookies yet.");
  });
  it("error shows an alert and a retry", () => {
    const html = render({ status: "error", errorCode: "unavailable" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });
  it("Load more only with hasMore", () => {
    expect(render()).not.toContain("Load more");
    expect(render({ hasMore: true })).toContain("Load more");
  });
});
