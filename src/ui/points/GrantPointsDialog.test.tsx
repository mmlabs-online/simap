import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrantPointsDialogView, type GrantPointsDialogViewProps } from "./GrantPointsDialog";

const noop = () => {};
const base: GrantPointsDialogViewProps = {
  memberName: "Lan",
  limits: { perGrantCap: 50, monthlyBudget: 300, used: 50, remaining: 250 },
  amount: "",
  reason: "Thanks!!",
  submitting: false,
  error: null,
  summaryId: "sum",
  hintId: "hint",
  onAmount: noop,
  onReason: noop,
  onClose: noop,
  onSubmit: noop,
};
const render = (p: Partial<GrantPointsDialogViewProps> = {}) =>
  renderToStaticMarkup(<GrantPointsDialogView {...base} {...p} />);

describe("GrantPointsDialogView", () => {
  it("shows the title, the member and the Manager summary linked to submit", () => {
    const html = render();
    expect(html).toContain("Grant cookies");
    expect(html).toContain("Lan");
    expect(html).toContain("Remaining this month: 250 of 300 cookies. Up to 50 cookies per grant.");
    expect(html).toContain('id="sum"');
    expect(html).toContain('aria-describedby="sum"');
  });

  it("shows the Admin summary", () => {
    const html = render({
      limits: { perGrantCap: 500, monthlyBudget: null, used: null, remaining: null },
    });
    expect(html).toContain("Up to 500 cookies per grant. No monthly limit.");
    expect(html).not.toContain("cookie.png");
  });

  it("loading limits disable submit; no budget disables submit and says so", () => {
    const submit = (html: string) =>
      html.match(/<button[^>]*type="submit"[^>]*>/)![0].replace(/class="[^"]*"/, "");
    expect(submit(render({ limits: null }))).toContain("disabled");
    expect(render({ limits: null })).toContain("Loading your limits");
    const none = render({
      limits: { perGrantCap: 50, monthlyBudget: 300, used: 300, remaining: 0 },
    });
    expect(submit(none)).toContain("disabled");
    expect(none).toContain("No monthly budget left.");
    expect(submit(render())).not.toContain("disabled");
  });

  it("labelled numeric points field, reason with counter and hint, error alert", () => {
    const html = render({ error: "Nope" });
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain(">Cookies<");
    expect(html).toContain(">Reason<");
    expect(html).toContain("8/200");
    expect(html).toContain('aria-describedby="hint"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Nope");
  });
});
