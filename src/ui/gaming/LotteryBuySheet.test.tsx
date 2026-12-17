import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lotteryCopy } from "../copy/lottery";
import { LotteryBuySheetView, type LotteryBuySheetViewProps } from "./LotteryBuySheet";
import { lotteryState } from "./lottery-fixtures";
import type { LotteryBuy } from "./useLotteryBuy";

const copy = lotteryCopy;
const noop = () => {};
const NOW = Date.parse("2026-12-15T08:00:00Z");

const buyState = (over: Partial<LotteryBuy> = {}): LotteryBuy => ({
  pick: [null, null, null],
  slip: [],
  addIssue: null,
  bought: null,
  issues: [],
  block: "empty",
  remaining: 500,
  cap: 500,
  rule: "exact",
  price: 5,
  balance: 100,
  busy: false,
  message: null,
  setDigit: noop,
  random: noop,
  add: noop,
  remove: noop,
  clearBought: noop,
  submit: noop,
  ...over,
});
const html = (over: Partial<LotteryBuySheetViewProps> = {}, buy: Partial<LotteryBuy> = {}) =>
  renderToStaticMarkup(
    <LotteryBuySheetView
      open
      state={lotteryState()}
      serverMs={NOW}
      gate={{ show: true }}
      buy={buyState(buy)}
      onClose={noop}
      {...over}
    />,
  );

describe("LotteryBuySheetView", () => {
  it("dialog labelled; jackpot, Draw #12, sr-only draw line, countdown aria-hidden", () => {
    const out = html();
    const id = /<dialog[^>]*aria-labelledby="([^"]+)"/.exec(out)![1]!;
    expect(out).toContain(`id="${id}"`);
    expect(out).toContain("1,200 cookies");
    expect(out).toContain("Draw #12");
    expect(out).toContain('<p class="sr-only">Draw #12 at 16:00 (UTC+7)</p>');
    expect(out).toContain('aria-hidden="true"');
    expect(html({ open: false })).toBe("");
  });

  it("three labelled radiogroups of native radios", () => {
    const out = html({}, { pick: [0, 4, null] });
    const groups = out.split('role="radiogroup"').slice(1);
    expect(groups).toHaveLength(3);
    const names: string[] = [];
    groups.forEach((g, i) => {
      const labelled = /aria-labelledby="([^"]+)"/.exec(g)![1]!;
      const legend = new RegExp(
        `<legend id="${labelled.replace(/:/g, ":")}"[^>]*>([^<]+)</legend>`,
      );
      expect(legend.exec(g)![1]).toBe(["1st digit", "2nd digit", "3rd digit"][i]);
      const radios = g.split("</fieldset>")[0]!.match(/<input[^>]*type="radio"[^>]*>/g)!;
      expect(radios).toHaveLength(10);
      const nm = new Set(radios.map((r) => /name="([^"]+)"/.exec(r)![1]));
      expect(nm.size).toBe(1);
      names.push([...nm][0]!);
      const checked = radios.filter((r) => r.includes('checked=""'));
      expect(checked).toHaveLength(i < 2 ? 1 : 0);
      if (i === 0) expect(checked[0]).toContain('value="0"');
      if (i === 1) expect(checked[0]).toContain('value="4"');
    });
    expect(new Set(names).size).toBe(3);
  });

  it("big balls are one labelled image: 'Your number: 0 4 blank'", () => {
    expect(html({}, { pick: [0, 4, null] })).toContain(
      'role="img" aria-label="Your number: 0 4 blank"',
    );
  });

  it("Add ticket aria-disabled until the pick is complete; Random present", () => {
    const part = html({}, { pick: [0, 4, null] });
    expect(part).toMatch(/aria-disabled="true"[^>]*>Add ticket/);
    expect(part).toContain(`>${copy.sheet.random}<`);
    expect(html({}, { pick: [0, 4, 2] })).toMatch(/aria-disabled="false"[^>]*>Add ticket/);
  });

  it("add refusal is a role=alert (duplicate, held)", () => {
    for (const r of ["duplicate", "held"] as const) {
      const out = html({}, { addIssue: { reason: r } });
      expect(out).toContain(
        `<p role="alert" class="text-label text-danger">${copy.sheet.refused[r]}</p>`,
      );
    }
  });

  it("same-set refusal shows 'Same as 1 5 8' (slip and held) as role=alert", () => {
    const onSlip = html(
      {},
      { rule: "any_order", addIssue: { reason: "same", as: "158", held: false } },
    );
    expect(onSlip).toContain('<p role="alert" class="text-label text-danger">Same as 1 5 8.</p>');
    const held = html(
      {},
      { rule: "any_order", addIssue: { reason: "same", as: "158", held: true } },
    );
    expect(held).toContain("Same as 1 5 8, which you already hold.");
  });

  it("odds and rule lines: any_order shows both, exact shows the exact label and no odds", () => {
    const anyState = lotteryState({
      selling: { ...lotteryState().selling!, matchRule: "any_order", twoDigitPrize: 100 },
    });
    const any = html({ state: anyState }, { rule: "any_order", cap: 80 });
    expect(any).toContain(copy.sheet.odds);
    expect(any).toContain(
      "Match all 3 digits in any order: share the jackpot. Match 2: +100 cookies.",
    );
    const exact = html();
    expect(exact).not.toContain(copy.sheet.odds);
    expect(exact).toContain("This draw: exact order");
  });

  it("cap reason names the draw's limit: 80 on any_order, 500 on exact", () => {
    const slip = { slip: ["007"], issues: [null], block: "cap" as const, remaining: 0 };
    expect(html({}, { ...slip, rule: "any_order", cap: 80 })).toContain(
      "You can hold at most 80 tickets in this draw.",
    );
    expect(html({}, { ...slip, cap: 500 })).toContain(
      "You can hold at most 500 tickets in this draw.",
    );
  });

  it("slip: empty state; '007' and '042' chips with 'Remove ticket 007'; '2 tickets · 10 cookies'; balance", () => {
    expect(html()).toContain(copy.sheet.slipEmpty);
    const out = html({}, { slip: ["007", "042"], issues: [null, null], block: null });
    expect(out).toContain(">007<");
    expect(out).toContain(">042<");
    expect(out).toContain("Remove ticket 007");
    expect(out).toContain("2 tickets · 10 cookies");
    expect(out).toContain("Your balance: 100 cookies");
    expect(out).not.toContain(copy.sheet.slipEmpty);
  });

  it("slip chips: digits as aria-hidden balls; a held ticket gets a danger border and its issue line", () => {
    const out = html({}, { slip: ["007", "042"], issues: [null, "held"], block: null });
    expect(out).toContain('<span class="sr-only">007</span>');
    expect(out.match(/aria-hidden="true" class="flex size-7/g)).toHaveLength(6);
    expect(out.match(/border-danger/g)).toHaveLength(1);
    expect(out).toContain(
      `<span class="w-0 min-w-full text-caption text-danger">${copy.buy.issue.held}</span>`,
    );
  });

  it("Buy aria-disabled + aria-describedby reason for short, cap(3), sales_closed; no reason line when empty", () => {
    const slip = { slip: ["007"], issues: [null] };
    for (const [block, text] of [
      ["short", copy.buy.block.short],
      ["cap", "You can buy 3 more tickets in this draw."],
      ["sales_closed", copy.buy.block.sales_closed],
    ] as const) {
      const out = html({}, { ...slip, block, remaining: 3 });
      const buyBtn = /<button[^>]*>Buy<\/button>/.exec(out)![0];
      expect(buyBtn).toContain('aria-disabled="true"');
      const id = /aria-describedby="([^"]+)"/.exec(buyBtn)![1]!;
      expect(out).toContain(`<p id="${id}" class="text-caption text-text-secondary">${text}</p>`);
    }
    const empty = html();
    expect(/<button[^>]*>Buy<\/button>/.exec(empty)![0]).not.toContain("aria-describedby");
    expect(empty).not.toContain(copy.buy.block.empty);
    expect(/<button[^>]*>Buy<\/button>/.exec(html({}, { ...slip, block: null }))![0]).toContain(
      'aria-disabled="false"',
    );
  });

  it("away (gate 'walk') disables Buy with 'Walk up to the kiosk to buy'", () => {
    const out = html(
      { gate: { show: false, reason: "walk" } },
      { slip: ["007"], issues: [null], block: null },
    );
    expect(/<button[^>]*>Buy<\/button>/.exec(out)![0]).toContain('aria-disabled="true"');
    expect(out).toContain("Walk up to the kiosk to buy");
  });

  it("refusal keeps the slip: error message role=alert and both chips still rendered", () => {
    const out = html(
      {},
      {
        slip: ["007", "042"],
        issues: [null, null],
        block: null,
        message: { kind: "error", text: "Nope" },
      },
    );
    expect(out).toContain('<p role="alert" class="text-label text-danger">Nope</p>');
    expect(out).toContain(">007<");
    expect(out).toContain(">042<");
  });

  it("success view: role=status 'Bought 042, 117 for 10 cookies.', Buy more and Done; no radiogroups", () => {
    const out = html(
      {},
      {
        bought: ["042", "117"],
        message: { kind: "success", text: copy.buy.success(["042", "117"], 10) },
      },
    );
    expect(out).toContain("Bought 042, 117 for 10 cookies.");
    expect(out).toContain('role="status"');
    expect(out).toContain(copy.sheet.buyMore);
    expect(out).toContain(copy.sheet.done);
    expect(out).not.toContain("radiogroup");
  });

  it("no draw on sale: closed text, no picker", () => {
    const out = html({ state: lotteryState({ selling: null }), gate: null, buy: null });
    expect(out).toContain(copy.closed);
    expect(out).not.toContain("radiogroup");
  });

  it("390 px layout: digit grid grid-cols-5 sm:grid-cols-10, balls size-11", () => {
    const out = html();
    expect(out).toContain("grid-cols-5");
    expect(out).toContain("sm:grid-cols-10");
    expect(out).toContain("size-11");
  });
});
