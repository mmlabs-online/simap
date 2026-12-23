import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { petBattleCopy } from "../copy/pet-battle";
import * as fx from "./battle-fixtures";
import { acceptView, noPetView, openView, waitingView, type ViewParts } from "./StakeViews";

vi.mock("../roomlayout/useWornSheets", () => ({ useWornSheets: (base: unknown) => base }));

const copy = petBattleCopy.sheet;
const render = (v: ViewParts) =>
  renderToStaticMarkup(
    <>
      {v.body}
      {v.footer}
    </>,
  ).replaceAll("&#x27;", "'");

const common = { me: fx.myStateFixture, busy: false, failure: null, openIt: null };
const open = (o: Partial<Parameters<typeof openView>[0]> = {}) =>
  render(openView({ ...common, stake: "1", onStake: () => {}, onSubmit: () => {}, ...o }));
const accept = (o: Partial<Parameters<typeof acceptView>[0]> = {}) =>
  render(
    acceptView({
      ...common,
      battle: fx.spectatorOpenFixture,
      onSubmit: () => {},
      onClose: () => {},
      ...o,
    }),
  );

describe("stake sheets", () => {
  it("shows the pet, the balance, what is left today and the stake", () => {
    const html = open();
    expect(html).toContain("Your pet: Shiba");
    expect(html).toContain("Balance: 125 cookies");
    expect(html).toContain("Left to stake today: 40 cookies");
    expect(html).toContain('value="1"');
    expect(html).toContain('aria-disabled="false"');
  });

  it("an impossible stake says why and disables Challenge", () => {
    const html = open({ stake: "21" });
    expect(html).toContain("The highest stake is 20 cookies.");
    expect(html).toContain('aria-disabled="true"');
  });

  it("accept shows both amounts and both pets", () => {
    const html = accept();
    expect(html).toContain("Lan challenges you with Black cat.");
    expect(html).toContain("Stake 10 cookies? The winner takes 20.");
    expect(html).toContain("Your pet: Shiba");
    expect(html).toContain(copy.stakeAndBattle);
    expect(html).toContain(copy.notNow);
  });

  it("no pet links to the picker and has no confirm", () => {
    const html = render(noPetView());
    expect(html).toContain(copy.noPet);
    expect(html).toContain('href="/portal"');
    expect(html).not.toContain("<button");
  });

  it("both stake sheets carry the line", () => {
    expect(open()).toContain(copy.fun);
    expect(accept()).toContain(copy.fun);
  });

  it("a refusal is an alert and keeps the stake", () => {
    const failure = { ok: false as const, code: "too_far", status: 422 };
    const html = open({ stake: "7", failure });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Walk up to the arena to battle.");
    expect(html).toContain('value="7"');
  });

  it("already in a battle offers to open it", () => {
    expect(open({ openIt: () => {} })).toContain(`>${copy.openIt}<`);
    expect(open()).not.toContain(`>${copy.openIt}<`);
  });
});

describe("waiting", () => {
  const view = (left: string | null) =>
    render(waitingView({ battle: fx.waitingFixture, left, onCancel: () => {} }));

  it("shows the server's stake, the countdown and the closing note", () => {
    const html = view("01:45");
    expect(html).toContain("Your stake: 10 cookies. The winner takes 20.");
    expect(html).toMatch(/role="timer"[^>]*>Expires in 01:45</);
    expect(html).toContain(copy.cancelNote);
    expect(html).toContain(`>${copy.cancel}<`);
  });

  it("past expiry, before the re-read", () => {
    expect(view(null)).toContain(copy.expiring);
  });
});
