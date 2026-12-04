import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { devicesCopy } from "../copy/devices";
import { BulkConfirmBody } from "./BulkConfirmDialog";

describe("BulkConfirmBody", () => {
  it("take back / delete body and submit label carry the count; delete says it can't be undone", () => {
    const take = renderToStaticMarkup(<BulkConfirmBody kind="take_back" count={12} />);
    expect(take).toContain("12 devices");
    expect(take).not.toContain("undone");
    const del = renderToStaticMarkup(<BulkConfirmBody kind="delete" count={1} />);
    expect(del).toContain("1 device");
    expect(del).toContain("can&#x27;t be undone");
    expect(devicesCopy.bulk.confirm.take_back.submit(12)).toBe("Take back 12 devices");
    expect(devicesCopy.bulk.confirm.delete.submit(1)).toBe("Delete 1 device");
  });
});
