import { describe, expect, it } from "vitest";
import { verifyDraw } from "@/lib/lottery/commit";
import { newDrawSecret } from "./secret";

const ORG = "0a1b2c3d-0000-4000-8000-000000000001";

describe("newDrawSecret", () => {
  it("32-byte salt and commitment that verifyDraw accepts; 2,000 numbers stay in 0..999 and vary", async () => {
    const s = newDrawSecret(ORG, 4);
    expect(s.salt).toHaveLength(32);
    expect(s.commitment).toHaveLength(32);
    expect(
      await verifyDraw({
        orgId: ORG,
        drawNo: 4,
        number: s.number,
        saltHex: s.salt.toString("hex"),
        commitmentHex: s.commitment.toString("hex"),
      }),
    ).toBe(true);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const n = newDrawSecret(ORG, 1).number;
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(999);
      seen.add(n);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
