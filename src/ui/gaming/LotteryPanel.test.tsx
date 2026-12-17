import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lotteryCopy } from "../copy/lottery";
import { LotteryPanelView, type LotteryPanelViewProps } from "./LotteryPanel";
import { draw, lotteryState, myResult, result } from "./lottery-fixtures";

const copy = lotteryCopy;
const noop = () => {};
const NOW = Date.parse("2026-12-15T08:00:00Z");
const near = { checkedInRoomId: "r1", near: true, superAdmin: false };
const props = (over: Partial<LotteryPanelViewProps> = {}): LotteryPanelViewProps => ({
  open: true,
  status: "ready",
  state: lotteryState(),
  serverMs: NOW,
  viewer: near,
  announce: "",
  onClose: noop,
  onRetry: noop,
  ...over,
});
const html = (over: Partial<LotteryPanelViewProps> = {}) =>
  renderToStaticMarkup(<LotteryPanelView {...props(over)} />);

describe("LotteryPanelView states", () => {
  it("loading, error with Retry", () => {
    expect(html({ status: "loading", state: null, serverMs: null })).toContain(copy.loading);
    const err = html({ status: "error", state: null, serverMs: null });
    expect(err).toContain(copy.loadError);
    expect(err).toContain(copy.retry);
    expect(html({ open: false })).toBe("");
  });

  it('open hero card: jackpot at text-title, "Draw #N", time (UTC+7), countdown, price; no fun line, no open-draw commitment (D213)', () => {
    const out = html();
    expect(out).toContain("1,200 cookies");
    expect(out).toContain("Draw #12");
    expect(out).toContain("16:00 (UTC+7)");
    expect(out).toContain("Ticket price: 5 cookies");
    expect(out).toContain("Draws in 1:00:00");
    expect(out).toMatch(/<p class="text-title[^"]*">1,200 cookies<\/p>/);
    expect(out).not.toContain(copy.fun);
    expect(out).not.toContain("a".repeat(64));
    expect(out).not.toContain("<details");
  });

  it("a jackpot waiting on an earlier draw shows the note", () => {
    const out = html({ state: lotteryState({ selling: draw({ jackpotPending: true }) }) });
    expect(out).toContain(copy.jackpotPending(11));
    expect(out).not.toContain("1,200 cookies");
  });

  it("no Buy controls for a near member (no radiogroup, no 'Buy' button); walk line for a far one; check-in line elsewhere", () => {
    const out = html();
    expect(out).not.toContain("radiogroup");
    expect(out).not.toContain(">Buy<");
    expect(out).not.toContain(copy.gate.walk);
    const far = html({ viewer: { ...near, near: false } });
    expect(far).not.toContain("radiogroup");
    expect(far).toContain("Walk up to the kiosk to buy");
    const elsewhere = html({ viewer: { ...near, checkedInRoomId: null } });
    expect(elsewhere).toContain("Check in to this room first.");
  });

  it('pending: "No new tickets. Draw #12 still settles at 16:00", no Buy; closed: "SiLoteri is closed", results still listed', () => {
    const pending = html({ state: lotteryState({ enabled: false }) });
    expect(pending).toContain("No new tickets. Draw #12 still settles at 16:00.");
    const closed = html({
      state: lotteryState({ enabled: false, selling: null, results: [result()] }),
    });
    expect(closed).toContain("SiLoteri is closed");
    expect(closed).toContain("Draw #11");
  });

  it("results: bordered list; winners only when non-null, else the count; rows do not expand and show no hash, salt or check steps (D213)", () => {
    const rows = [
      result({ id: "a", winners: ["Mai", "Linh"] }),
      result({ id: "b", drawNo: 10, winners: null }),
    ];
    const out = html({ state: lotteryState({ results: rows }) });
    expect(out).toContain("Winners: Mai, Linh");
    expect(out).toContain("2 winning tickets");
    expect(out).toContain("Draw #11");
    expect(out).toContain("Number 4 7 2");
    expect(out).toContain(
      '<ul class="flex flex-col overflow-hidden rounded-xl border border-border"',
    );
    expect(out).not.toContain("aria-expanded");
    expect(out).not.toContain("aria-controls");
    expect(out).not.toContain("salt-11");
    expect(out).not.toContain("b".repeat(64));
    expect(out).not.toMatch(/[0-9a-f]{64}/);
    expect(out).not.toContain("SHA-256");
    expect(out).not.toContain("How to check");
  });

  it('super-admin: no "My tickets", no Buy', () => {
    const state = lotteryState({ selling: draw({ myTickets: ["001"] }) });
    expect(html({ state })).toContain(copy.myTickets);
    const out = html({ state, viewer: { ...near, superAdmin: true } });
    expect(out).not.toContain(copy.myTickets);
    expect(out).toContain(copy.gate.super_admin);
  });

  it("my tickets: numbers per open draw as ball chips in a labelled list; empty text without tickets", () => {
    const out = html({ state: lotteryState({ selling: draw({ myTickets: ["001", "472"] }) }) });
    expect(out).toContain(">001<");
    expect(out).toContain(">472<");
    expect(out).toContain(`<ul aria-label="${copy.myTickets}"`);
    expect(out).toContain("rounded-full");
    expect(html()).toContain(copy.noTickets);
  });

  it("the walk line is a muted info row with a decorative icon", () => {
    const out = html({ viewer: { ...near, near: false } });
    expect(out).toMatch(
      /<p class="flex[^"]*text-text-secondary"><span[^>]*aria-hidden="true"[^>]*>info<\/span>/,
    );
    expect(out).toContain("Walk up to the kiosk to buy");
  });
});

describe("LotteryPanelView a11y", () => {
  it("dialog labelled, countdown aria-hidden + sr-only line, one polite live region", () => {
    const out = html({ announce: "Draw in 1 minute." });
    expect(out).toMatch(/<dialog[^>]*aria-labelledby="([^"]+)"/);
    const id = /aria-labelledby="([^"]+)"/.exec(out)![1]!;
    expect(out).toContain(`id="${id}"`);
    expect(out).toContain('<p class="sr-only">Draw #12 at 16:00 (UTC+7)</p>');
    expect(out).toContain('aria-hidden="true"');
    expect(out.match(/aria-live="polite"/g)).toHaveLength(1);
    expect(out).toContain("Draw in 1 minute.");
    expect(out).toContain("Draws in 1:00:00");
  });

  it("sales closed and drawing phases", () => {
    const closed = html({ serverMs: Date.parse("2026-12-15T08:59:30Z") });
    expect(closed).toContain("Sales closed");
    const drawing = html({ serverMs: Date.parse("2026-12-15T09:00:01Z") });
    expect(drawing).toContain("Drawing");
  });
});

describe("LotteryPanelView D219", () => {
  const any = { matchRule: "any_order" as const, twoDigitPrize: 100 };
  it("result row: three digit balls, 2-digit line on any_order with prize > 0; none on exact (labelled) or prize 0", () => {
    const row = (over = {}) =>
      html({ state: lotteryState({ results: [result({ id: "a", ...over })] }) });
    const withTwo = row({ ...any, twoDigitTicketCount: 3 });
    expect(withTwo).toContain("3 tickets matched 2 digits · 100 cookies each");
    expect(withTwo.match(/>[472]<\/span>/g)).toHaveLength(3);
    expect(withTwo).not.toContain("Exact order");
    const exact = row({ matchRule: "exact", twoDigitTicketCount: 0 });
    expect(exact).not.toContain("matched 2 digits");
    expect(exact).toContain("Exact order");
    expect(row({ ...any, twoDigitPrize: 0, twoDigitTicketCount: 0 })).not.toContain(
      "matched 2 digits",
    );
  });

  it("result rows never name 2-digit winners", () => {
    const out = html({
      state: lotteryState({
        results: [result({ ...any, twoDigitTicketCount: 2, winners: ["Jackpot Jane"] })],
      }),
    });
    expect(out).toContain("Winners: Jackpot Jane");
    expect(out).toContain("2 tickets matched 2 digits");
  });

  it("just-settled draw: my tickets with badges; hidden for super admin and when not the newest", () => {
    const mine = myResult({ drawId: "a" });
    const state = (id: string) =>
      lotteryState({ results: [result({ id, ...any })], myResults: [mine] });
    const out = html({ state: state("a") });
    expect(out).toContain(">Jackpot<");
    expect(out).toContain("1 5 9, 2 digits");
    expect(html({ state: state("a"), viewer: { ...near, superAdmin: true } })).not.toContain(
      "1 5 9, 2 digits",
    );
    expect(html({ state: state("other") })).not.toContain("1 5 9, 2 digits");
  });
});
