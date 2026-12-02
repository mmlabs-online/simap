import { describe, expect, it } from "vitest";
import { routeErrorCode } from "./route-error";

describe("routeErrorCode", () => {
  it('digest "1234567890" kept', () => {
    expect(routeErrorCode("1234567890")).toBe("1234567890");
  });
  it("uppercase hex is lowercased and kept", () => {
    expect(routeErrorCode("ABCDEF12")).toBe("abcdef12");
  });
  it("undefined, empty, spaces/symbols and 65+ chars fall back to render_error", () => {
    for (const d of [undefined, "", "ab cd", "a-b", "x".repeat(65)]) {
      expect(routeErrorCode(d)).toBe("render_error");
    }
  });
});
