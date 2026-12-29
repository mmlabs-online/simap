import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { xidachSheetCopy } from "../copy/xidach";
import { openView } from "./OpenView";

const render = (o: Partial<Parameters<typeof openView>[0]> = {}) => {
  const v = openView({
    balance: 300,
    fields: { minBet: "5", maxBet: "20", bank: "120" },
    onField: () => {},
    onSubmit: () => {},
    busy: false,
    locked: false,
    failure: null,
    openIt: null,
    ...o,
  });
  return renderToStaticMarkup(
    <>
      {v.body}
      {v.footer}
    </>,
  ).replaceAll("&#x27;", "'");
};

describe("open sheet", () => {
  it("asks for the range and the bank and says what the banker can lose", () => {
    const html = render();
    expect(html).toContain("Your balance: 300 cookies");
    for (const label of ["Lowest bet", "Highest bet", "Your bank"]) {
      expect(html).toContain(`>${label}</label>`);
    }
    expect(html).toContain("Covers 3 bets of 20. At least 40.");
    expect(html).toContain('id="xidach-lose"');
    expect(html).toContain("You can lose up to 120 cookies");
    expect(html).toContain("Just for fun. Cookies have no cash value.");
    expect(html).toContain('aria-describedby="xidach-lose"');
    expect(html).toContain('aria-disabled="false"');
  });

  it.each([
    ["100", "100"],
    ["120", "120"],
    ["300", "120"],
  ])("with a bank of %s and a highest bet of 10, at most %s can be lost", (bank, most) => {
    const html = render({ fields: { minBet: "1", maxBet: "10", bank }, balance: 500 });
    expect(html).toContain(`You can lose up to ${most} cookies`);
    expect(html).toContain("The whole bank is held now.");
  });

  it("says no possible loss for a bank above the balance", () => {
    const html = render({ fields: { minBet: "1", maxBet: "100", bank: "301" } });
    expect(html).not.toContain("You can lose");
    expect(html).toContain('aria-describedby="xidach-bank-error"');
  });

  it("never says the bank covers more bets than there are players", () => {
    expect(render({ fields: { minBet: "1", maxBet: "1", bank: "900" } })).toContain(
      "Covers 6 bets of 1.",
    );
  });

  it("an error names its field, is linked to it and disables the button", () => {
    const html = render({ fields: { minBet: "5", maxBet: "20", bank: "39" } });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="xidach-bank-hint xidach-bank-error"');
    expect(html).toMatch(/id="xidach-bank-error" role="alert"[^>]*>Bank must be at least 40/);
    expect(html).toContain('aria-describedby="xidach-lose xidach-bank-error"');
    expect(html).toContain('aria-disabled="true"');
  });

  it("after a lost answer the fields are locked and the button tries again", () => {
    const html = render({
      locked: true,
      failure: { ok: false, code: "unavailable", status: null },
    });
    expect(html.match(/readOnly=""/g)).toHaveLength(3);
    expect(html).toContain(
      "We could not confirm this. Try again: your cookies are held only once.",
    );
    expect(html).toContain(`>${xidachSheetCopy.retry}<`);
  });

  it("offers the last round only when there is one, and keeps the button off while blocked", () => {
    expect(render()).not.toContain("See your last round");
    expect(render({ onLast: () => {} })).toContain("See your last round");
    expect(render({ blocked: true })).toContain('aria-disabled="true"');
    expect(render({ blocked: true })).toContain(">Open round<");
  });

  it("does not offer the last round over an unconfirmed or unanswered request", () => {
    for (const state of [{ busy: true }, { locked: true }, { blocked: true }]) {
      expect(render({ onLast: () => {}, ...state })).not.toContain("See your last round");
    }
  });

  it("a sheet reopened during a request shows what was sent, also in what can be lost", () => {
    const fields = { minBet: "1", maxBet: "10", bank: "100" };
    const html = render({ fields, locked: true, busy: true, balance: 20 });
    expect(html).toContain('value="100"');
    expect(html).toContain("You can lose up to 100 cookies");
    expect(html).not.toContain('role="alert"');
    expect(html).toContain(">Opening…<");
  });

  it("a refusal is an alert; already playing offers the way there", () => {
    const failure = { ok: false as const, code: "too_far", status: 422 };
    expect(render({ failure })).toContain("Walk up to the table.");
    expect(render({ openIt: () => {} })).toContain(`>${xidachSheetCopy.goToRound}<`);
  });
});
