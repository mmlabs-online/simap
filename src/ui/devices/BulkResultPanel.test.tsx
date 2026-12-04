import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BulkResultPanel } from "./BulkResultPanel";
import type { BulkResultView } from "./bulk-result";

const view = (skipped: BulkResultView["skipped"]): BulkResultView => ({
  action: "delete",
  tone: "status",
  headline: "Deleted 1 of 2 devices.",
  skipped,
});

describe("BulkResultPanel", () => {
  it("headline in role=status; a skipped table (Name, Inventory no., Reason) only when rows exist; Dismiss button", () => {
    const rows = [{ id: "a", name: "Máy in", inventoryNumber: "INV-1", reason: "At a seat" }];
    const html = renderToStaticMarkup(<BulkResultPanel view={view(rows)} onDismiss={() => {}} />);
    expect(html).toMatch(/role="status"[^>]*>Deleted 1 of 2 devices\./);
    for (const t of [
      "Name",
      "Inventory no.",
      "Reason",
      "Máy in",
      "INV-1",
      "At a seat",
      "Dismiss",
    ]) {
      expect(html).toContain(t);
    }
    expect(html).toContain('scope="col"');
    const none = renderToStaticMarkup(<BulkResultPanel view={view([])} onDismiss={() => {}} />);
    expect(none).not.toContain("<table");
    expect(none).toContain("Dismiss");
  });
});
