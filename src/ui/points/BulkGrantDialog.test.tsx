import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { bulkResultView } from "./bulk-grant-form";
import { BulkGrantDialogView, type BulkGrantDialogViewProps } from "./BulkGrantDialog";

const noop = () => {};
const base: BulkGrantDialogViewProps = {
  mode: "ids",
  limits: { perGrantCap: 500, weeklyBudget: null, used: null, remaining: null },
  count: 42,
  amount: "5",
  reason: "Thanks!!",
  submitting: false,
  error: null,
  result: null,
  summaryId: "sum",
  hintId: "hint",
  confirmId: "conf",
  onAmount: noop,
  onReason: noop,
  onClose: noop,
  onSubmit: noop,
};
const render = (p: Partial<BulkGrantDialogViewProps> = {}) =>
  renderToStaticMarkup(<BulkGrantDialogView {...base} {...p} />);

describe("BulkGrantDialogView form", () => {
  it("shows title, cap line, confirm line linked to submit and the counter", () => {
    const html = render();
    expect(html).toContain("Give cookies to selected members");
    expect(html).toContain("Up to 500 cookies per grant. No weekly limit.");
    expect(html).toContain("Give 5 cookies to 42 members, 210 cookies in total.");
    expect(html).toContain('id="conf"');
    expect(html).toContain('aria-describedby="conf"');
    expect(html).toContain("8/200");
    expect(html).not.toContain("every active member");
  });
  it("all mode has the note and its own wording", () => {
    const html = render({ mode: "all" });
    expect(html).toContain("Give cookies to all active members");
    expect(html).toContain("not only the members in the current list");
    expect(html).toContain("to all 42 active members");
  });
  it("submit is disabled while limits or the count load and when the count is 0", () => {
    const disabled = (h: string) => /<button[^>]*type="submit"[^>]*disabled=""/.test(h);
    expect(disabled(render())).toBe(false);
    expect(disabled(render({ limits: null }))).toBe(true);
    expect(disabled(render({ mode: "all", count: null }))).toBe(true);
    expect(disabled(render({ mode: "all", count: 0 }))).toBe(true);
  });
  it("renders the error in the alert line", () => {
    expect(render({ error: "A single grant can be at most 500 cookies." })).toContain(
      'role="alert"',
    );
  });
});

describe("BulkGrantDialogView result", () => {
  it("lists granted and skipped with no Cancel button", () => {
    const skipped = Array.from({ length: 120 }, (_, i) => ({
      id: `m${i}`,
      code: "inactive" as const,
    }));
    const result = bulkResultView({ granted: 3, skipped }, (id) =>
      id === "m0" ? "Lan" : undefined,
    );
    const html = render({ result });
    expect(html).toContain('role="status"');
    expect(html).toContain("Gave 5 cookies to 3 members.");
    expect(html).toContain("Skipped 120 members");
    expect(html).toContain("Lan: Not an active member.");
    expect(html).toContain("and 70 more");
    expect(html).not.toContain("Cancel");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(">Close<");
  });
});
