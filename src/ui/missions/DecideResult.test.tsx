import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DecideResult } from "./DecideResult";
import type { DecideSummary } from "./missions-state";

const summary = (over: Partial<DecideSummary> = {}): DecideSummary => ({
  decision: "approve",
  done: 2,
  requested: 3,
  tone: "status",
  heading: "Approved 2 of 3 claims",
  skipped: [
    { id: "c", name: "Nguyễn Thị Lan", reason: "Over your monthly budget (10 points left)." },
  ],
  ...over,
});
const render = (s: DecideSummary) =>
  renderToStaticMarkup(<DecideResult summary={s} onDismiss={() => {}} />);

describe("DecideResult", () => {
  it("heading is focusable (tabIndex -1) and shows the counts", () => {
    const html = render(summary());
    expect(html).toMatch(/<h4[^>]*tabindex="-1"[^>]*>Approved 2 of 3 claims<\/h4>/);
  });
  it("skipped table: caption, member and reason columns, diacritics kept", () => {
    const html = render(summary());
    expect(html).toContain("<caption");
    expect(html).toContain('scope="col"');
    expect(html).toContain("Member");
    expect(html).toContain("Reason");
    expect(html).toContain("Nguyễn Thị Lan");
    expect(html).toContain("10 points left");
    expect(html).toContain("1 claim was skipped");
    expect(html).toContain("Skipped claims stay selected");
  });
  it("no skipped claims -> no table", () => {
    expect(render(summary({ skipped: [] }))).not.toContain("<table");
  });
  it("role status, or alert when nothing was done; Dismiss button", () => {
    expect(render(summary())).toContain('role="status"');
    const alert = render(summary({ tone: "alert", done: 0 }));
    expect(alert).toContain('role="alert"');
    expect(alert).toContain("Dismiss");
  });
});
