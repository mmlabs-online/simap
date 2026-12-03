import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BulkConfirmBody } from "./BulkDialogs";

describe("BulkConfirmBody", () => {
  it("take-back body states the count and the skip hint", () => {
    const html = renderToStaticMarkup(<BulkConfirmBody kind="take_back" count={3} />);
    expect(html).toContain("3 selected devices return to the org inventory");
    expect(html).toContain("skipped and listed afterwards");
  });

  it("delete body states the count, that it can't be undone and the skip hint", () => {
    const html = renderToStaticMarkup(<BulkConfirmBody kind="delete" count={2} />);
    expect(html).toContain("2 selected devices are deleted");
    expect(html).toContain("can&#x27;t be undone");
    expect(html).toContain("skipped and listed afterwards");
  });
});
