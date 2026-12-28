import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PointsHistoryItem } from "@/lib/points/history";
import { MemberPointsDialogView, type MemberPointsDialogViewProps } from "./MemberPointsDialog";

const noop = () => {};
const item = (o: Partial<PointsHistoryItem> = {}): PointsHistoryItem => ({
  id: "1",
  amount: 20,
  source: "grant",
  reason: "Great",
  date: "2026-12-09",
  createdAt: "2026-12-09T03:00:00.000Z",
  actor: { displayName: "Minh" },
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  ...o,
});
const base: MemberPointsDialogViewProps = {
  mode: "admin",
  memberName: "Lan",
  active: true,
  balance: { month: "2026-12", spend: 120, earnedThisMonth: 45, earnedAllTime: 300 },
  balanceError: null,
  history: {
    items: [item({ id: "a" }), item({ id: "b", source: "purchase", amount: -5 })],
    status: "ready",
    errorCode: null,
    hasMore: false,
    loadingMore: false,
    onLoadMore: noop,
    onRetry: noop,
    onReverse: noop,
    emptyText: "None",
    liveText: "",
  },
  reverse: null,
  error: null,
  submitting: false,
  hintId: "hint",
  onClose: noop,
  onSubmit: noop,
};
const render = (p: Partial<MemberPointsDialogViewProps> = {}) =>
  renderToStaticMarkup(<MemberPointsDialogView {...base} {...p} />);

describe("MemberPointsDialogView", () => {
  it("admin history: balance, Reverse only where allowed, Close", () => {
    const html = render();
    expect(html).toContain("Cookies for Lan");
    expect(html).toContain("<dl");
    expect(html.match(/>Reverse</g)).toHaveLength(1);
    expect(html).toContain(">Close<");
    expect(html).not.toContain(">Back<");
    expect(html).not.toContain("Deactivated");
  });

  it("D253: the Top Hoa Hậu switch for an Admin only; its state, saving and error", () => {
    const s = { checked: true, saving: false, errorCode: null, onChange: noop };
    const sw = (html: string) => /<input[^>]*role="switch"[^>]*>/.exec(html)?.[0];
    expect(sw(render())).toBeUndefined();
    expect(sw(render({ mode: "manager", earnersHidden: s }))).toBeUndefined();
    const on = render({ earnersHidden: s });
    expect(on).toContain("Leave out of Top Hoa Hậu");
    expect(sw(on)).toContain('checked=""');
    const failed = render({ earnersHidden: { ...s, saving: true, errorCode: "unavailable" } });
    expect(sw(failed)).toContain('disabled=""');
    expect(failed).toContain('role="alert"');
  });

  it("shows the Deactivated pill for an inactive member", () => {
    expect(render({ active: false })).toContain("Deactivated");
  });

  it("manager view: own grants only, no balance, no Reverse", () => {
    const html = render({
      mode: "manager",
      balance: null,
      active: null,
      history: { ...base.history, onReverse: undefined },
    });
    expect(html).toContain("Cookies you gave Lan");
    expect(html).toContain("Only the cookies you granted to this member are shown.");
    expect(html).not.toContain("<dl");
    expect(html).not.toContain(">Reverse<");
  });

  it("reverse step: summary, below-zero note, required reason, Reverse entry and Back", () => {
    const html = render({
      reverse: { item: item(), reason: "", onReason: noop },
    });
    expect(html).toContain("Lan will lose 20 cookies");
    expect(html).toContain("Their spend balance can go below zero.");
    expect(html).toMatch(/<textarea[^>]*required/);
    expect(html).toContain(">Reverse entry<");
    expect(html).toContain(">Back<");
    expect(html).not.toContain("<dl");
  });

  it("admin view has no cookie icon and no browser note", () => {
    const html = render({});
    expect(html).not.toContain("cookie.png");
    expect(html).not.toContain("not browser cookies");
  });
  it("admin view: balance card precedes the History heading", () => {
    const html = render();
    expect(html.indexOf("<dl")).toBeLessThan(html.indexOf(">Cookie history</h3>"));
    expect(html.indexOf(">Cookie history</h3>")).toBeLessThan(html.indexOf("Great"));
  });

  it("reverse view: the Reverse entry heading precedes the summary", () => {
    const html = render({ reverse: { item: item(), reason: "", onReason: noop } });
    expect(html.indexOf(">Reverse entry</h3>")).toBeLessThan(html.indexOf("Lan will lose"));
  });
});
