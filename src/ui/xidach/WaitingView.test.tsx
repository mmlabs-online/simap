import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { waitingView } from "./WaitingView";
import * as fx from "./xidach-fixtures";

const render = (o: Partial<Parameters<typeof waitingView>[0]> = {}) => {
  const v = waitingView({
    round: fx.viewFixture(fx.LAN.memberId),
    seconds: 42,
    busy: null,
    failure: null,
    closeCancels: false,
    onDeal: () => {},
    onCancel: () => {},
    ...o,
  });
  return renderToStaticMarkup(
    <>
      {v.lead}
      {v.header}
      {v.body}
      {v.footer}
    </>,
  );
};
const bets = fx.recordFixture(fx.TWO_BETS);

describe("waiting sheet", () => {
  it("a banker without a bet may cancel; Deal says why it waits", () => {
    const html = render({ closeCancels: true });
    expect(html).toContain("Players 0 of 6");
    expect(html).toContain("Bank 120 · held");
    expect(html).toContain("Closes in 42 s if nobody bets");
    expect(html).toContain(">Cancel round<");
    expect(html).toContain('aria-describedby="xidach-deal-reason"');
    expect(html).toMatch(/id="xidach-deal-reason"[^>]*>Needs at least one bet\./);
    expect(html).toContain("Closing this cancels the round.");
  });

  it("with bets the banker sees each one and can only deal", () => {
    const html = render({ round: fx.viewFixture(fx.LAN.memberId, bets) });
    expect(html).toContain("Players 2 of 6");
    expect(html).toContain("Bình · bet 10");
    expect(html).toContain("Đặng Thị Phương Thảo · bet 20");
    expect(html).toMatch(/role="timer"[^>]*>Dealing in 42 s at the latest</);
    expect(html).not.toContain("Cancel round");
    expect(html).toContain('aria-disabled="false"');
    expect(html).toContain("The round goes on if you close this.");
  });

  it("a player sees their own bet, no other bet and no bank", () => {
    const record = fx.recordFixture([...fx.TWO_BETS, { ...fx.MINH, bet: 7 }], { bank: 200 });
    const html = render({ round: fx.viewFixture(fx.MINH.memberId, record) });
    expect(html).toContain("Your bet 7 · 14 held");
    expect(html).toContain(">Bình</li>");
    expect(html).not.toContain("bet 10");
    expect(html).not.toContain("200");
    expect(html).not.toContain("<button");
    expect(html).toContain("Closing this does not take your bet back.");
  });

  it("after a refused cancel it no longer says that closing cancels", () => {
    const html = render({
      failure: { ok: false, code: "too_many_xidach_requests", status: 429 },
    });
    expect(html).toContain("The round goes on if you close this.");
    expect(html).not.toContain("Closing this cancels the round.");
  });

  it("names who bet while the round was being cancelled", () => {
    const html = render({
      round: fx.viewFixture(fx.LAN.memberId, bets),
      failure: { ok: false, code: "round_has_bets", status: 409 },
    });
    expect(html).toContain("Đặng Thị Phương Thảo just bet, so the round goes on.");
  });

  it("shows that it is cancelling or dealing", () => {
    expect(render({ busy: "cancel" })).toContain(">Cancelling…<");
    expect(render({ busy: "deal", round: fx.viewFixture(fx.LAN.memberId, bets) })).toContain(
      ">Dealing…<",
    );
  });

  it("in the panel warns that leaving cancels too; folded it keeps only that line", () => {
    expect(render({ closeCancels: true })).not.toContain("leaving the page");
    const open = render({ closeCancels: true, panel: "open" });
    expect(open).toContain("Closing this or leaving the page cancels the round.");
    expect(open).toContain("Players 0 of 6");
    const folded = render({ closeCancels: true, panel: "folded" });
    expect(folded).toContain("Closing this or leaving the page cancels the round.");
    expect(folded).not.toContain("Players 0 of 6");
    expect(folded).not.toContain("<button");
    expect(folded).not.toContain('role="timer"');
  });

  it("has the count and the one timer on the felt; folded none", () => {
    const parts = (panel?: "folded") =>
      waitingView({
        round: fx.viewFixture(fx.LAN.memberId, bets),
        seconds: 42,
        busy: null,
        failure: null,
        closeCancels: false,
        panel,
        onDeal: () => {},
        onCancel: () => {},
      });
    const header = renderToStaticMarkup(<>{parts().header}</>);
    expect(header).toContain("Players 2 of 6");
    expect(header.match(/role="timer"/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<>{parts().body}</>)).not.toContain('role="timer"');
    expect(parts("folded").header).toBeUndefined();
  });
});
