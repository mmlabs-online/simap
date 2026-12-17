import { describe, expect, it } from "vitest";
import type { BulkGrantReport } from "@/lib/points/bulk-grant";
import { pointsCopy } from "../copy/points";
import {
  bulkConfirm,
  bulkResultView,
  bulkTotal,
  createBulkSubmitter,
  toBulkGrantBody,
  type BulkSendResult,
} from "./bulk-grant-form";
import { validateGrantForm } from "./grant-form";

const d = (amount: string, reason = "Great work") => ({ amount, reason });

describe("bulkConfirm", () => {
  it("shows count and total with plural rules", () => {
    expect(bulkConfirm(d("5"), 42, "ids")).toBe(
      "Give 5 cookies to 42 members, 210 cookies in total.",
    );
    expect(bulkConfirm(d("1"), 1, "ids")).toBe("Give 1 cookie to 1 member, 1 cookie in total.");
    expect(bulkConfirm(d("2"), 1000, "ids")).toBe(
      "Give 2 cookies to 1,000 members, 2,000 cookies in total.",
    );
  });
  it("all mode wording", () => {
    expect(bulkConfirm(d(" 5 "), 42, "all")).toBe(
      "Give 5 cookies to all 42 active members, 210 cookies in total.",
    );
  });
  it("returns null for a bad amount, count or an unsafe total", () => {
    for (const a of ["", "0", "1.5", "-3"]) expect(bulkConfirm(d(a), 3, "ids")).toBeNull();
    expect(bulkConfirm(d("5"), null, "ids")).toBeNull();
    expect(bulkConfirm(d("5"), 0, "all")).toBeNull();
    expect(bulkConfirm(d(String(Number.MAX_SAFE_INTEGER)), 2, "ids")).toBeNull();
    expect(bulkTotal(3, 4)).toBe(12);
  });
});

describe("validation reuses validateGrantForm", () => {
  const limits = { perGrantCap: 500, weeklyBudget: null, used: null, remaining: null };
  it("rejects 0, 1.5, over cap, empty and 201 code points", () => {
    for (const a of ["0", "1.5", "501"]) expect(validateGrantForm(d(a), limits).ok).toBe(false);
    expect(validateGrantForm(d("5", " "), limits).ok).toBe(false);
    expect(validateGrantForm(d("5", "x".repeat(201)), limits).ok).toBe(false);
    expect(validateGrantForm(d("5"), limits).ok).toBe(true);
  });
});

describe("toBulkGrantBody", () => {
  it("builds the ids and all shapes", () => {
    expect(toBulkGrantBody(d(" 5 ", " ok "), { mode: "ids", ids: ["a"] }, "r1")).toEqual({
      memberIds: ["a"],
      amount: 5,
      reason: "ok",
      requestId: "r1",
    });
    expect(toBulkGrantBody(d("5"), { mode: "all" }, "r2")).toEqual({
      all: true,
      amount: 5,
      reason: "Great work",
      requestId: "r2",
    });
  });
  it("sends the reason in NFC", () => {
    const nfd = "Cảm ơn".normalize("NFD");
    const b = toBulkGrantBody(d("5", ` ${nfd} `), { mode: "all" }, "r");
    expect(b.reason).toBe("Cảm ơn".normalize("NFC"));
  });
});

describe("createBulkSubmitter", () => {
  const ok: BulkSendResult = { ok: true, status: 200, value: { granted: 1, skipped: [] } };
  const refused: BulkSendResult = { ok: false, code: "grant_limit", status: 422 };
  const net: BulkSendResult = { ok: false, code: "unavailable", status: null };
  const down: BulkSendResult = { ok: false, code: "unavailable", status: 503 };
  function make(results: BulkSendResult[]) {
    let n = 0;
    const sent: string[] = [];
    const gate: { release: (() => void) | null } = { release: null };
    const s = createBulkSubmitter({
      newId: () => `id${++n}`,
      send: async (b) => {
        sent.push(b.requestId);
        if (gate.release === null && results.length > 1)
          await new Promise<void>((r) => (gate.release = r));
        return results.shift() ?? ok;
      },
    });
    const go = () => s.submit((id) => toBulkGrantBody(d("5"), { mode: "all" }, id));
    return { go, sent, gate };
  }
  it("a second submit while in flight sends nothing", async () => {
    const t = make([ok, ok]);
    const first = t.go();
    expect(await t.go()).toBeNull();
    t.gate.release?.();
    expect(await first).toEqual(ok);
    expect(t.sent).toHaveLength(1);
    await t.go();
    expect(t.sent).toHaveLength(2);
  });
  it("keeps the id after a network error and a 503, rotates after 200 and 422", async () => {
    const t = make([net]);
    await t.go();
    const u = make([down]);
    await u.go();
    await t.go();
    expect(t.sent).toEqual(["id1", "id1"]);
    await u.go();
    expect(u.sent[0]).toBe(u.sent[1]);
    const v = make([ok, refused]);
    v.gate.release = () => {};
    await v.go();
    await v.go();
    expect(v.sent[0]).not.toBe(v.sent[1]);
    const w = make([refused]);
    await w.go();
    await w.go();
    expect(w.sent[0]).not.toBe(w.sent[1]);
  });
});

describe("bulkResultView", () => {
  const names = new Map([["a", "Lan"]]);
  const nameOf = (id: string) => names.get(id);
  it("names, reasons, fallback and unknown name", () => {
    const report: BulkGrantReport = {
      granted: 3,
      skipped: [
        { id: "a", code: "self_grant" },
        { id: "x", code: "inactive" },
        { id: "y", code: "not_found" },
        { id: "z", code: "not_allowed" },
        { id: "w", code: "weird" as never },
      ],
    };
    const v = bulkResultView(report, nameOf);
    expect(v.granted).toBe(3);
    expect(v.rows.map((r) => r.name)).toEqual([
      "Lan",
      ...Array(4).fill(pointsCopy.bulk.unknownMember),
    ]);
    expect(v.rows.map((r) => r.reason)).toEqual([
      pointsCopy.bulk.reasons.self_grant,
      pointsCopy.bulk.reasons.inactive,
      pointsCopy.bulk.reasons.not_found,
      pointsCopy.bulk.reasons.not_allowed,
      pointsCopy.bulk.reasonFallback,
    ]);
    expect(v.more).toBe(0);
  });
  it("caps at 50 rows and counts the rest", () => {
    const skipped = Array.from({ length: 120 }, (_, i) => ({
      id: `m${i}`,
      code: "inactive" as const,
    }));
    const v = bulkResultView({ granted: 0, skipped }, nameOf);
    expect(v.rows).toHaveLength(50);
    expect(v.more).toBe(70);
    expect(bulkResultView({ granted: 2, skipped: [] }, nameOf).rows).toEqual([]);
  });
});
