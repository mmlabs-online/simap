import { describe, expect, it } from "vitest";
import { buyBlock, draftIssues, draftNumbers, randomFree, sanitizeDigits } from "./picker";

describe("picker", () => {
  it("sanitizeDigits strips non-digits, keeps leading zeros, caps 3", () => {
    expect(sanitizeDigits("0a4-7")).toBe("047");
    expect(sanitizeDigits("12345")).toBe("123");
    expect(sanitizeDigits("007")).toBe("007");
    expect(sanitizeDigits("x")).toBe("");
  });

  it('draftIssues: incomplete ("47"), duplicate in draft, already held; empty rows ignored', () => {
    expect(draftIssues(["047", "47", "", "047", "500"], ["500"])).toEqual([
      null,
      "incomplete",
      null,
      "duplicate",
      "held",
    ]);
    expect(draftNumbers(["047", "", "1"])).toEqual(["047", "1"]);
  });

  it("buyBlock order: sales_closed, empty, invalid, cap (count > remaining), short (total > balance); null balance never blocks", () => {
    const base = {
      rows: ["001", "002"],
      held: [],
      remaining: 10,
      price: 5,
      balance: 100,
      phase: "selling" as const,
    };
    expect(buyBlock(base)).toBeNull();
    expect(buyBlock({ ...base, phase: "salesClosed", rows: [""] })).toBe("sales_closed");
    expect(buyBlock({ ...base, phase: "drawing" })).toBe("sales_closed");
    expect(buyBlock({ ...base, rows: ["", ""] })).toBe("empty");
    expect(buyBlock({ ...base, rows: ["001", "01"], remaining: 0 })).toBe("invalid");
    expect(buyBlock({ ...base, remaining: 1, balance: 0 })).toBe("cap");
    expect(buyBlock({ ...base, balance: 9 })).toBe("short");
    expect(buyBlock({ ...base, balance: 10 })).toBeNull();
    expect(buyBlock({ ...base, balance: null })).toBeNull();
  });

  it("randomFree never returns a held or drafted number, returns null when all 1000 are taken, is uniform via rejection (fake uint16 sequence)", () => {
    const all = Array.from({ length: 1000 }, (_, i) => String(i).padStart(3, "0"));
    expect(randomFree(all, () => 0)).toBeNull();
    const taken = all.filter((n) => n !== "000" && n !== "999");
    expect(randomFree(taken, () => 0)).toBe("000");
    expect(randomFree(taken, () => 1)).toBe("999");
    // 2 free numbers: limit 65536, no rejection. 3 free: limit 65535, so 65535 is rejected.
    const three = all.filter((n) => !["001", "002", "003"].includes(n));
    const seq = [65535, 65534];
    expect(randomFree(three, () => seq.shift()!)).toBe("003");
    expect(seq).toEqual([]);
    for (let u = 0; u < 200; u++) {
      const n = randomFree(["000", "001"], () => u);
      expect(["000", "001"]).not.toContain(n);
    }
  });
});
