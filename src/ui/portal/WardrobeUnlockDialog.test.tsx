import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WardrobeUnlockDialog, type WardrobeUnlockDialogProps } from "./WardrobeUnlockDialog";

const props = (over: Partial<WardrobeUnlockDialogProps> = {}): WardrobeUnlockDialogProps => ({
  item: { name: "Tee", price: 250 },
  spend: 300,
  submitting: false,
  error: null,
  check: { ok: true },
  onClose: () => {},
  onConfirm: () => {},
  ...over,
});
const render = (over: Partial<WardrobeUnlockDialogProps> = {}) =>
  renderToStaticMarkup(<WardrobeUnlockDialog {...props(over)} />);

describe("WardrobeUnlockDialog", () => {
  it("renders nothing without an item", () => {
    expect(render({ item: null })).toBe("");
  });

  it("title, price, balance after, final-purchase text and the submit label", () => {
    const html = render();
    expect(html).toContain("Unlock Tee?");
    expect(html).toContain("Price: 250 cookies");
    expect(html).toContain("Balance after: 50 cookies");
    expect(html).toContain("Purchases are final");
    expect(html.match(/<img[^>]*cookie\.png/g)).toHaveLength(2);
    expect(html).toContain("Unlock for 250 cookies");
  });

  it("short balance: submit disabled and described by the visible reason", () => {
    const html = render({ spend: 210, check: { ok: false, reason: "short", need: 40 } });
    const submit = html.match(/<button[^>]*type="submit"[^>]*>/)![0];
    expect(submit).toContain("disabled");
    const id = submit.match(/aria-describedby="([^"]+)"/)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain("You need 40 more cookies");
    expect(html).not.toContain("Balance after");
  });

  it("error is an alert; submitting shows the busy label and Cancel is disabled", () => {
    const html = render({ error: "NOPE", submitting: true });
    expect(html).toMatch(/role="alert"[^>]*>NOPE</);
    expect(html).toContain("Unlocking…");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Cancel</);
  });
});
