import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lotteryCopy } from "../copy/lottery";
import { LotteryBuyForm } from "./LotteryBuyForm";
import { LotteryPanelView, type LotteryPanelViewProps } from "./LotteryPanel";
import { draw, lotteryState, result } from "./lottery-fixtures";
import type { LotteryBuy } from "./useLotteryBuy";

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
  buyArea: <div data-buy-area="" />,
  onClose: noop,
  onRetry: noop,
  ...over,
});
const html = (over: Partial<LotteryPanelViewProps> = {}) =>
  renderToStaticMarkup(<LotteryPanelView {...props(over)} />);

const buyState = (over: Partial<LotteryBuy> = {}): LotteryBuy => ({
  rows: ["047", ""],
  issues: [null, null],
  block: null,
  remaining: 500,
  price: 5,
  balance: 100,
  busy: false,
  message: null,
  setRow: noop,
  addRow: noop,
  removeRow: noop,
  random: noop,
  submit: noop,
  ...over,
});

describe("LotteryPanelView states", () => {
  it("loading, error with Retry", () => {
    expect(html({ status: "loading", state: null, serverMs: null })).toContain(copy.loading);
    const err = html({ status: "error", state: null, serverMs: null });
    expect(err).toContain(copy.loadError);
    expect(err).toContain(copy.retry);
    expect(html({ open: false })).toBe("");
  });

  it('open: jackpot, "Draw #N", time (UTC+7), price, full commitment in <code>, fun line', () => {
    const out = html();
    expect(out).toContain("1,200 cookies");
    expect(out).toContain("Draw #12");
    expect(out).toContain("16:00 (UTC+7)");
    expect(out).toContain("Ticket price: 5 cookies");
    expect(out).toContain(`<code class="text-caption break-all">${"a".repeat(64)}</code>`);
    expect(out).toContain("Just for fun. Cookies have no cash value.");
  });

  it("a jackpot waiting on an earlier draw shows the note", () => {
    const out = html({ state: lotteryState({ selling: draw({ jackpotPending: true }) }) });
    expect(out).toContain(copy.jackpotPending(11));
    expect(out).not.toContain("1,200 cookies");
  });

  it('Buy area only when gate shows; otherwise "Walk up to the kiosk to buy"', () => {
    expect(html()).toContain("data-buy-area");
    expect(html()).not.toContain(copy.gate.walk);
    const far = html({ viewer: { ...near, near: false } });
    expect(far).not.toContain("data-buy-area");
    expect(far).toContain("Walk up to the kiosk to buy");
    const elsewhere = html({ viewer: { ...near, checkedInRoomId: null } });
    expect(elsewhere).not.toContain("data-buy-area");
    expect(elsewhere).toContain("Check in to this room first.");
  });

  it('pending: "No new tickets. Draw #12 still settles at 16:00", no Buy; closed: "SiLoteri is closed", results still listed', () => {
    const pending = html({ state: lotteryState({ enabled: false }) });
    expect(pending).toContain("No new tickets. Draw #12 still settles at 16:00.");
    expect(pending).not.toContain("data-buy-area");
    const closed = html({
      state: lotteryState({ enabled: false, selling: null, results: [result()] }),
    });
    expect(closed).toContain("SiLoteri is closed");
    expect(closed).toContain("Draw #11");
    expect(closed).not.toContain("data-buy-area");
  });

  it("results: winners only when non-null, else the count; verify section ids and aria-expanded", () => {
    const rows = [
      result({ id: "a", winners: ["Mai", "Linh"] }),
      result({ id: "b", drawNo: 10, winners: null }),
    ];
    const out = html({ state: lotteryState({ results: rows }), openResultId: "a" });
    expect(out).toContain("Winners: Mai, Linh");
    expect(out).toContain("2 winning tickets");
    expect(out).toContain('aria-expanded="true"');
    expect(out).toContain('aria-expanded="false"');
    const controls = [...out.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]!);
    expect(controls).toHaveLength(2);
    for (const id of controls) expect(out).toContain(`id="${id}"`);
    expect(out).toContain("salt-11");
    expect(out).toContain("How to check");
    expect(out).toContain("org-1:11:472:salt-11");
  });

  it('super-admin: no "My tickets", no Buy', () => {
    const state = lotteryState({ selling: draw({ myTickets: ["001"] }) });
    expect(html({ state })).toContain(copy.myTickets);
    const out = html({ state, viewer: { ...near, superAdmin: true } });
    expect(out).not.toContain(copy.myTickets);
    expect(out).not.toContain("data-buy-area");
    expect(out).toContain(copy.gate.super_admin);
  });

  it("my tickets: numbers per open draw", () => {
    const out = html({ state: lotteryState({ selling: draw({ myTickets: ["001", "472"] }) }) });
    expect(out).toContain(">001<");
    expect(out).toContain(">472<");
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

describe("LotteryBuyForm", () => {
  it("input labels and attributes; remove only with several rows", () => {
    const out = renderToStaticMarkup(<LotteryBuyForm buy={buyState()} />);
    expect(out).toContain("Ticket 1 number");
    expect(out).toContain("Ticket 2 number");
    expect(out).toContain('inputMode="numeric"');
    expect(out).toContain('maxLength="3"');
    expect(out).toContain('value="047"');
    expect(out).toContain("Remove ticket 1");
    expect(out).toContain("1 ticket · 5 cookies");
    expect(out).toContain("Your balance: 100 cookies");
    expect(out).toContain(copy.buy.random);
    const single = renderToStaticMarkup(
      <LotteryBuyForm buy={buyState({ rows: [""], issues: [null] })} />,
    );
    expect(single).not.toContain("Remove ticket");
  });

  it("a disabled Buy carries aria-disabled and aria-describedby to its visible reason", () => {
    const out = renderToStaticMarkup(<LotteryBuyForm buy={buyState({ block: "short" })} />);
    expect(out).toContain('aria-disabled="true"');
    const id = /aria-describedby="([^"]+)"/.exec(out)![1]!;
    expect(out).toContain(`id="${id}"`);
    expect(out).toContain(copy.buy.block.short);
    const cap = renderToStaticMarkup(
      <LotteryBuyForm buy={buyState({ block: "cap", remaining: 3 })} />,
    );
    expect(cap).toContain("You can buy 3 more tickets in this draw.");
    const ok = renderToStaticMarkup(<LotteryBuyForm buy={buyState()} />);
    expect(ok).toContain('aria-disabled="false"');
    expect(ok).not.toContain("aria-describedby");
  });

  it("messages: error is an alert, success a status; an issue is described", () => {
    const err = renderToStaticMarkup(
      <LotteryBuyForm
        buy={buyState({ message: { kind: "error", text: "Nope" }, issues: ["held", null] })}
      />,
    );
    expect(err).toContain('role="alert"');
    expect(err).toContain(copy.buy.issue.held);
    expect(err).toContain('aria-invalid="true"');
    const ok = renderToStaticMarkup(
      <LotteryBuyForm buy={buyState({ message: { kind: "success", text: "Done" } })} />,
    );
    expect(ok).toContain('role="status"');
  });
});
