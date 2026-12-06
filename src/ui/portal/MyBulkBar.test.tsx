import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MyBulkBar } from "./MyBulkBar";

const p = { onReturn() {}, onTransfer() {}, onPlace() {}, onClear() {} };

describe("MyBulkBar", () => {
  it("renders nothing at 0", () => {
    expect(renderToStaticMarkup(<MyBulkBar {...p} count={0} busy={false} />)).toBe("");
  });
  it("shows '3 selected', Return to inventory, Transfer, Place / move and Clear; all disabled while busy", () => {
    const html = renderToStaticMarkup(<MyBulkBar {...p} count={3} busy={false} />);
    for (const t of [
      "3 selected",
      "Return to inventory",
      "Transfer",
      "Place / move",
      "Clear selection",
    ]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain('disabled=""');
    expect(
      renderToStaticMarkup(<MyBulkBar {...p} count={3} busy />).match(/disabled=""/g),
    ).toHaveLength(4);
  });
});
