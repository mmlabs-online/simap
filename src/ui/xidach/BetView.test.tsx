import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { betView } from "./BetView";
import * as fx from "./xidach-fixtures";

const round = fx.viewFixture(fx.MINH.memberId, fx.recordFixture([{ ...fx.BINH, bet: 10 }]), true);
const render = (o: Partial<Parameters<typeof betView>[0]> = {}) => {
  const v = betView({
    balance: 300,
    round,
    value: "10",
    onValue: () => {},
    onSubmit: () => {},
    busy: false,
    locked: false,
    failure: null,
    openIt: null,
    seconds: 44,
    ...o,
  });
  return renderToStaticMarkup(
    <>
      {v.body}
      {v.footer}
    </>,
  ).replaceAll("&#x27;", "'");
};

describe("bet sheet", () => {
  it("shows banker, range, what is still covered, balance and the most the player can lose", () => {
    const html = render();
    expect(html).toContain(">Lan</dd>");
    expect(html).toContain("5 to 20");
    expect(html).toContain("Highest bet the bank still covers");
    expect(html).toContain(">20</span>");
    expect(html).toContain("Your balance: 300 cookies");
    expect(html).toMatch(/role="timer"[^>]*>44 s left to bet</);
    expect(html).toContain("You can lose up to 20 cookies");
    expect(html).toContain("We hold twice your bet. A normal win or loss is 10.");
    expect(html).toContain(
      '<span lang="vi">Ngũ linh</span>, <span lang="vi">Xì dách</span> and <span lang="vi">Xì bàng</span> pay double: 20.',
    );
    expect(html).toContain("A bet is final.");
    expect(html).toContain("Just for fun. Cookies have no cash value.");
    expect(html).toContain('aria-describedby="xidach-lose"');
    expect(html).toContain(">Bet 10<");
  });

  it("without a cap guesses no number and keeps the form", () => {
    const html = render({ round: fx.viewFixture(fx.MINH.memberId) });
    expect(html).toContain("Not known yet");
    expect(html).toContain('aria-disabled="false"');
  });

  it("has no form when the bank is used up or the table is full", () => {
    expect(render({ round: { ...round, betCap: 0 } })).toContain("The bank is used up.");
    const full = { ...round, players: Array.from({ length: 6 }, () => round.players[0]!) };
    const html = render({ round: full });
    expect(html).toContain("This table is full.");
    expect(html).not.toContain("<input");
    expect(html).not.toContain('type="submit"');
  });

  it("a `bank_limit` answer lowers the cap, keeps the typed bet and says so once", () => {
    const failure = { ok: false as const, code: "bank_limit", status: 422, cap: 7 };
    const html = render({ failure });
    expect(html).toContain('value="10"');
    expect(html.match(/The bank can only cover up to 7 now\./g)).toHaveLength(1);
    expect(html).toContain('aria-disabled="true"');
  });

  it("shows a bet on its way and the most it can lose", () => {
    const html = render({ value: "20", locked: true, busy: true });
    expect(html).toContain('value="20"');
    expect(html).toContain("You can lose up to 40 cookies");
    expect(html).toContain(">Betting…<");
  });

  it("names the cookies needed and locks the field after a lost answer", () => {
    expect(render({ balance: 19 })).toContain("You do not have enough cookies. You need 20.");
    const html = render({ locked: true, failure: { ok: false, code: "internal", status: 500 } });
    expect(html).toContain('readOnly=""');
    expect(html).toContain(">Try again<");
  });
});
