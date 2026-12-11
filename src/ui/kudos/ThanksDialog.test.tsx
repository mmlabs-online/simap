import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { KudosBudgetDto } from "@/lib/points/kudos";
import { ThanksDialogView, type ThanksDialogViewProps } from "./ThanksDialog";

const noop = () => {};
const B: KudosBudgetDto = {
  weeklyBudget: 3,
  used: 1,
  remaining: 2,
  points: 5,
  weekStart: "2026-12-07",
  resetsAt: "2026-12-13T17:00:00.000Z",
};
const base: ThanksDialogViewProps = {
  recipientName: "Lan",
  budget: B,
  reason: "Great help",
  submitting: false,
  sent: false,
  error: null,
  summaryId: "sum",
  hintId: "hint",
  onReason: noop,
  onClose: noop,
  onSubmit: noop,
};
const render = (p: Partial<ThanksDialogViewProps> = {}) =>
  renderToStaticMarkup(<ThanksDialogView {...base} {...p} />);
const submit = (html: string) =>
  html.match(/<button[^>]*type="submit"[^>]*>/)![0].replace(/class="[^"]*"/, "");

describe("ThanksDialogView", () => {
  it("shows the title and the recipient name intact", () => {
    const html = render({ recipientName: "Nguyễn Thị Lan" });
    expect(html).toContain("Send a cookie");
    expect(html).toContain("Nguyễn Thị Lan");
  });
  it("loading the budget disables submit", () => {
    const html = render({ budget: null });
    expect(submit(html)).toContain("disabled");
    expect(html).toContain("Loading your sends left");
  });
  it("summary: left, points and reset, linked to submit", () => {
    const html = render({ recipientName: "Lan" });
    const summary = /<p id="sum"[^>]*>(.*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(summary.replace(/<[^>]*>/g, "")).toBe(
      "Sends left this week: 2 of 3. Lan gets 5 cookies. Resets on Monday (UTC+7).",
    );
    expect(
      summary.match(/<img[^>]*src="\/sprites\/cookie\.png"[^>]*alt=""[^>]*width="16"/g),
    ).toHaveLength(1);
    expect(html).toContain('id="sum"');
    expect(html).toContain('aria-describedby="sum"');
    expect(submit(html)).not.toContain("disabled");
  });
  it("budget 0 disables submit and says so", () => {
    const html = render({ budget: { ...B, remaining: 0 } });
    expect(submit(html)).toContain("disabled");
    expect(html).toContain("You have no sends left this week.");
  });
  it("error is an alert", () => {
    expect(render({ error: "Nope" })).toMatch(/role="alert"[^>]*>Nope</);
  });
  it("textarea is labelled with a hint; the counter is aria-hidden", () => {
    const html = render({ reason: "abc" });
    expect(html).toContain("Reason");
    expect(html).toContain('aria-describedby="hint"');
    expect(html).toContain('id="hint"');
    expect(html).toMatch(/aria-hidden="true"[^>]*>3\/200</);
  });
  it("sent state: status line, updated summary, no textarea, no Cancel, Close", () => {
    const html = render({ sent: true, budget: { ...B, remaining: 1 } });
    expect(html).toMatch(/role="status"[^>]*>Cookie sent to Lan\.</);
    expect(html).toContain("Sends left this week: 1 of 3.");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Cancel");
    expect(html).toMatch(/type="submit"[^>]*>Close</);
  });
});
