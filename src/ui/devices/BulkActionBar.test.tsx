import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BulkActionBar } from "./BulkActionBar";

describe("BulkActionBar", () => {
  it("shows the count and the four actions; all disabled while busy", () => {
    const p = {
      count: 2,
      onAssign() {},
      onTakeBack() {},
      onDelete() {},
      onExport() {},
      onClear() {},
    };
    const html = renderToStaticMarkup(<BulkActionBar {...p} busy={false} />);
    for (const t of ["2 selected", "Assign", "Take back", "Delete", "Export selected"]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain('disabled=""');
    expect(renderToStaticMarkup(<BulkActionBar {...p} busy />).match(/disabled=""/g)).toHaveLength(
      5,
    );
  });
});
