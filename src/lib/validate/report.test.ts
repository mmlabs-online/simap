import { describe, expect, it } from "vitest";
import { REPORT_LIMITS } from "@/lib/report/contract";
import { validateReport } from "./report";

const ok = { summary: "Map fails", details: "It never loads", type: "broken" };

describe("validateReport", () => {
  it("accepts a valid report and returns NFC-trimmed values", () => {
    expect(validateReport({ ...ok, summary: "  Map fails  ", details: " x " })).toEqual({
      ok: true,
      value: { summary: "Map fails", details: "x", type: "broken" },
    });
  });
  it("keeps Vietnamese diacritics (NFD input comes back NFC, same letters)", () => {
    const nfc = "Bản đồ phòng không tải được";
    const r = validateReport({ ...ok, summary: nfc.normalize("NFD") });
    expect(r.ok && r.value.summary).toBe(nfc);
  });
  it("counts length in code points: exactly summaryMax passes, +1 fails; same for details", () => {
    const s = (n: number) => "😀".repeat(n);
    expect(validateReport({ ...ok, summary: s(REPORT_LIMITS.summaryMax) }).ok).toBe(true);
    const long = validateReport({ ...ok, summary: s(REPORT_LIMITS.summaryMax + 1) });
    expect(!long.ok && long.errors.summary).toBe("summary_too_long");
    expect(validateReport({ ...ok, details: s(REPORT_LIMITS.detailsMax) }).ok).toBe(true);
    const d = validateReport({ ...ok, details: s(REPORT_LIMITS.detailsMax + 1) });
    expect(!d.ok && d.errors.details).toBe("details_too_long");
  });
  it("strips control characters, keeps newline, return and tab", () => {
    const r = validateReport({ ...ok, summary: "a\x00b\x1bc", details: "x\ny\x7f\tz" });
    expect(r.ok && r.value).toMatchObject({ summary: "abc", details: "x\ny\tz" });
  });
  it("summary empty or whitespace-only is required; details may be empty", () => {
    for (const summary of ["", "   \n"]) {
      const r = validateReport({ ...ok, summary });
      expect(!r.ok && r.errors.summary).toBe("summary_required");
    }
    expect(validateReport({ ...ok, details: "" }).ok).toBe(true);
  });
  it("type outside REPORT_TYPES is refused", () => {
    const r = validateReport({ ...ok, type: "crash" });
    expect(!r.ok && r.errors.type).toBe("type_invalid");
  });
});
