import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GiftDialogView, type GiftDialogViewProps } from "./GiftDialog";
import { initialGift, type GiftState } from "./gift-form";

const noop = () => {};
const view = (state: Partial<GiftState> = {}, name = "An") =>
  renderToStaticMarkup(
    <GiftDialogView
      recipientName={name}
      state={{ ...initialGift, ...state }}
      balanceId="bal"
      hintId="hint"
      confirmId="conf"
      onAmount={noop}
      onMessage={noop}
      onClose={noop}
      onSubmit={noop}
    />,
  );
export type _P = GiftDialogViewProps;

describe("GiftDialogView form step", () => {
  it("shows the title, the recipient and a loading balance with the submit disabled", () => {
    const html = view({}, "Nguyễn Thị Hương");
    expect(html).toContain("Gift cookies");
    expect(html).toContain("Nguyễn Thị Hương");
    expect(html).toContain("Loading your balance…");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="bal"[^>]*>Review</);
  });
  it("shows the balance, singular and plural, and labels the amount input", () => {
    expect(view({ spend: 1 })).toContain("Your balance: 1 cookie.");
    const html = view({ spend: 20, message: "Hello" });
    expect(html).toContain("Your balance: 20 cookies.");
    expect(html).toContain("Cookies to give");
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('aria-describedby="hint-amount bal"');
    expect(html).toContain(">Review<");
    expect(html).not.toMatch(/disabled=""/);
  });
  it("a zero balance says so and disables the submit", () => {
    const html = view({ spend: 0 });
    expect(html).toContain("You have no cookies to give yet.");
    expect(html).toMatch(/disabled=""[^>]*aria-describedby="bal"/);
  });
  it("the message counter is hidden from screen readers", () => {
    expect(view({ spend: 5, message: "Hello" })).toContain('aria-hidden="true"');
    expect(view({ spend: 5, message: "Hello" })).toContain("5/200");
  });
  it("an amount error sets aria-invalid and shows an alert", () => {
    const html = view({
      spend: 5,
      error: "Enter a whole number of cookies, 1 or more.",
      errorField: "amount",
    });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
  });
});

describe("GiftDialogView confirm step", () => {
  it("asks the question, echoes the message and offers Back", () => {
    const html = view({ spend: 50, step: "confirm", amount: "20", message: "Thanks" });
    expect(html).toContain("Give 20 cookies to An?");
    expect(html).toContain("“Thanks”");
    expect(html).toContain(">Give 20 cookies<");
    expect(html).toContain(">Back<");
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-describedby="conf"');
    expect(html).not.toContain("Cookies to give");
  });
  it("one cookie is singular", () => {
    expect(view({ spend: 5, step: "confirm", amount: "1" })).toContain("Give 1 cookie to An?");
  });
  it("locked: shows the error, Close and Try again", () => {
    const html = view({ step: "confirm", amount: "5", locked: true, error: "Offline" });
    expect(html).toContain("Offline");
    expect(html).toContain(">Close<");
    expect(html).toContain(">Try again<");
  });
});

describe("GiftDialogView sent step", () => {
  it("says what was given, shows the new balance and only Close", () => {
    const html = view({ step: "sent", sent: { amount: 20, spend: 10 } });
    expect(html).toContain('role="status"');
    expect(html).toContain("You gave 20 cookies to An.");
    expect(html).toContain("Your balance: 10 cookies.");
    expect(html).toContain(">Close<");
    expect(html).not.toContain("Cancel");
  });
});
