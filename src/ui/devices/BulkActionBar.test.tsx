import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BulkActionBar } from "./BulkActionBar";

const noop = () => {};
const render = (p: { count?: number; truncated?: boolean; busy?: boolean } = {}) =>
  renderToStaticMarkup(
    <BulkActionBar
      count={p.count ?? 3}
      truncated={p.truncated ?? false}
      busy={p.busy ?? false}
      onTakeBack={noop}
      onDelete={noop}
      onExport={noop}
      onClear={noop}
    />,
  );

describe("BulkActionBar", () => {
  it("count text and four buttons; renders nothing at 0", () => {
    const html = render();
    expect(html).toContain("3 devices selected");
    for (const t of ["Take back", "Delete", "Export selected", "Clear selection"]) {
      expect(html).toContain(t);
    }
    expect(render({ count: 1 })).toContain("1 device selected");
    expect(render({ count: 0 })).toBe("");
  });

  it("buttons are disabled while busy; the truncated hint only when truncated", () => {
    expect(render({ busy: true }).match(/disabled/g)?.length).toBeGreaterThanOrEqual(4);
    expect(render()).not.toContain("disabled=");
    expect(render({ truncated: true })).toContain("covers only the devices shown");
    expect(render()).not.toContain("covers only");
  });
});
