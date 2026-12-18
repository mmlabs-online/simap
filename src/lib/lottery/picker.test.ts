import { describe, expect, it } from "vitest";
import {
  EMPTY_PICK,
  addToSlip,
  buyBlock,
  draftIssues,
  draftNumbers,
  pickFromNumber,
  pickNumber,
  randomFree,
  sanitizeDigits,
  setDigit,
} from "./picker";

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

describe("digit picker", () => {
  it("setDigit sets one position, returns a new tuple", () => {
    const p = setDigit(EMPTY_PICK, 1, 4);
    expect(p).toEqual([null, 4, null]);
    expect(p).not.toBe(EMPTY_PICK);
    expect(EMPTY_PICK).toEqual([null, null, null]);
  });

  it("pickNumber: null until all three set; keeps leading zeros (0,0,7 -> '007')", () => {
    expect(pickNumber([0, 0, null])).toBeNull();
    expect(pickNumber(EMPTY_PICK)).toBeNull();
    expect(pickNumber([0, 0, 7])).toBe("007");
  });

  it("pickFromNumber('042') -> [0,4,2]; round-trips every 000-999", () => {
    expect(pickFromNumber("042")).toEqual([0, 4, 2]);
    for (let n = 0; n < 1000; n++) {
      const s = String(n).padStart(3, "0");
      expect(pickNumber(pickFromNumber(s))).toBe(s);
    }
  });

  it("addToSlip appends; refuses held ('held') and already on slip ('duplicate'); never mutates", () => {
    const slip = ["007"];
    const ok = addToSlip(slip, "042", ["100"]);
    expect(ok).toEqual({ ok: true, slip: ["007", "042"] });
    expect(slip).toEqual(["007"]);
    expect(addToSlip(slip, "100", ["100"])).toEqual({ ok: false, reason: "held" });
    expect(addToSlip(slip, "007", [])).toEqual({ ok: false, reason: "duplicate" });
  });

  it("buyBlock with an empty slip ([]) is 'empty'", () => {
    const i = { held: [], remaining: 5, price: 10, balance: 100, phase: "selling" as const };
    expect(buyBlock({ ...i, rows: [] })).toBe("empty");
    expect(buyBlock({ ...i, rows: ["007"] })).toBeNull();
  });
});

/** A fake source: `first` once, then 0 (so a rejected draw retries with an accepted value). */
const once = (first: number) => {
  let used = false;
  return () => (used ? 0 : ((used = true), first));
};

describe("any_order picker (D219)", () => {
  it("addToSlip any_order: keeps the picked order; 158 over held 581 / slip 581 refused as same 581; exact unchanged", () => {
    expect(addToSlip([], "158", ["581"], "any_order")).toEqual({
      ok: false,
      reason: "same",
      as: "581",
      held: true,
    });
    expect(addToSlip(["581"], "158", [], "any_order")).toEqual({
      ok: false,
      reason: "same",
      as: "581",
      held: false,
    });
    expect(addToSlip(["001"], "581", [], "any_order")).toEqual({ ok: true, slip: ["001", "581"] });
    expect(addToSlip(["581"], "581", [], "any_order")).toEqual({ ok: false, reason: "duplicate" });
    expect(addToSlip(["158"], "581", [], "exact")).toEqual({ ok: true, slip: ["158", "581"] });
  });

  it("draftIssues and buyBlock any_order: same digit set is held / duplicate; exact unchanged", () => {
    expect(draftIssues(["158", "581"], [], "any_order")).toEqual([null, "duplicate"]);
    expect(draftIssues(["581"], ["158"], "any_order")).toEqual(["held"]);
    expect(draftIssues(["158", "581"], ["185"])).toEqual([null, null]);
    const i = {
      rows: ["158"],
      held: ["581"],
      remaining: 3,
      price: 5,
      balance: 100,
      phase: "selling" as const,
    };
    expect(buyBlock({ ...i, rule: "any_order" })).toBe("invalid");
    expect(buyBlock(i)).toBeNull();
    expect(
      buyBlock({ ...i, held: [], rows: ["001", "002", "003", "004"], rule: "any_order" }),
    ).toBe("cap");
  });

  it("randomFree any_order never returns a taken digit set, null when all 220 are taken, follows numbers", () => {
    for (let u = 0; u < 300; u++) {
      const n = randomFree(["158"], once(u * 211), "any_order")!;
      expect(n.split("").sort().join("")).not.toBe("158");
    }
    const sets = new Set<string>();
    for (let a = 0; a < 10; a++)
      for (let b = a; b < 10; b++) for (let c = b; c < 10; c++) sets.add(`${a}${b}${c}`);
    expect(randomFree([...sets], () => 0, "any_order")).toBeNull();
    // All sets free: u = 0..999 picks each number once (no rejection below the limit), so a pair set (3 numbers)
    // is hit 3x as often as a triple (1 number).
    const hits = new Map<string, number>();
    for (let u = 0; u < 1000; u++) {
      const n = randomFree([], once(u), "any_order")!;
      const k = n.split("").sort().join("");
      hits.set(k, (hits.get(k) ?? 0) + 1);
    }
    expect(hits.get("001")).toBe(3);
    expect(hits.get("000")).toBe(1);
  });
});
