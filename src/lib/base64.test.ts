import { describe, expect, it } from "vitest";
import { bytesToBase64 } from "./base64";

describe("bytesToBase64", () => {
  it("matches Buffer for 0, 1, 2 and 3 bytes and a ~2 MiB array", () => {
    const sizes = [0, 1, 2, 3, 2 * 1024 * 1024 + 5];
    for (const n of sizes) {
      const bytes = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 0xff);
      expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
    }
  });
});
