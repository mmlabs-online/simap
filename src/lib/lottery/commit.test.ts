import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { commitmentInput, formatNumber, pickNumber, verifyDraw } from "./commit";

const ORG = "0a1b2c3d-0000-4000-8000-000000000001";
const SALT = "ab".repeat(32);

describe("commit", () => {
  it("formatNumber pads to three digits; commitmentInput = org:no:nnn:salt", () => {
    expect(formatNumber(0)).toBe("000");
    expect(formatNumber(7)).toBe("007");
    expect(formatNumber(999)).toBe("999");
    expect(
      commitmentInput({ orgId: ORG.toUpperCase(), drawNo: 12, number: 7, saltHex: SALT }),
    ).toBe(`${ORG}:12:007:${SALT}`);
  });

  it("pickNumber: 63999 -> 999, 0 -> 0; 64000 and 65535 are rejected and the next value is used", () => {
    expect(pickNumber(() => 63999)).toBe(999);
    expect(pickNumber(() => 0)).toBe(0);
    const seq = [64000, 65535, 1234];
    expect(pickNumber(() => seq.shift()!)).toBe(234);
    for (let u = 0; u < 64000; u += 37) expect(pickNumber(() => u)).toBeLessThan(1000);
  });

  it("verifyDraw: true for the SHA-256 of the input; false for any changed part", async () => {
    const p = { orgId: ORG, drawNo: 12, number: 7, saltHex: SALT, commitmentHex: "" };
    p.commitmentHex = createHash("sha256").update(`${ORG}:12:007:${SALT}`).digest("hex");
    expect(await verifyDraw(p)).toBe(true);
    expect(await verifyDraw({ ...p, number: 8 })).toBe(false);
    expect(await verifyDraw({ ...p, saltHex: "cd".repeat(32) })).toBe(false);
    expect(await verifyDraw({ ...p, drawNo: 13 })).toBe(false);
    expect(await verifyDraw({ ...p, orgId: "0a1b2c3d-0000-4000-8000-000000000002" })).toBe(false);
    expect(await verifyDraw({ ...p, commitmentHex: "0".repeat(64) })).toBe(false);
  });
});
