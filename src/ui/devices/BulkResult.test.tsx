import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BulkSummary } from "./bulk-result";
import { BulkResult } from "./BulkResult";

const row = (i: number) => ({
  id: `id${i}`,
  name: `Dev ${i}`,
  inventoryNumber: `INV-${i}`,
  reason: "Has an owner.",
});
const summary = (n: number, done = 1): BulkSummary => ({
  action: "assign",
  requested: done + n,
  done,
  skipped: Array.from({ length: n }, (_, i) => row(i)),
  tone: done === 0 ? "alert" : "status",
});
const render = (s: BulkSummary) =>
  renderToStaticMarkup(<BulkResult summary={s} onDismiss={() => {}} />);

describe("BulkResult", () => {
  it("renders the done line and one row per skipped device (name, inventory number, reason)", () => {
    const html = render(summary(2));
    expect(html).toContain("1 of 3 devices assigned");
    expect(html).toContain("Dev 1");
    expect(html).toContain("INV-1");
    expect(html.match(/Has an owner\./g)).toHaveLength(2);
    expect(html).toContain('role="status"');
  });

  it("caps rows at 200 and shows 'Show all'", () => {
    const html = render(summary(250));
    expect(html.match(/<tr/g)).toHaveLength(201); // header + 200
    expect(html).toContain("Show all 250 skipped");
  });

  it("no skipped: no table; all skipped: alert", () => {
    expect(render(summary(0))).not.toContain("<table");
    expect(render(summary(1, 0))).toContain('role="alert"');
  });
});
