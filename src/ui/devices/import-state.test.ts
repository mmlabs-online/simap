import { describe, expect, it, vi } from "vitest";
import {
  DEVICE_IMPORT_COLUMNS,
  DEVICE_IMPORT_LIMITS,
  type ImportErrorCode,
  type ImportReport,
  type ImportWarningCode,
} from "@/lib/devices/import";
import { devicesCopy } from "../copy/devices";
import type { ImportReportResult } from "./device-import-api";
import {
  PICK,
  canConfirm,
  canImport,
  confirmStep,
  dryRunStep,
  isWholeFileRefusal,
  issueText,
  precheckFile,
  sortIssues,
  summaryNotice,
  type ImportState,
} from "./import-state";

const report = (over: Partial<ImportReport> = {}): ImportReport => ({
  okToImport: true,
  rows: 3,
  errors: [],
  warnings: [],
  summary: { create: 3, assign: 1, inventory: 2 },
  ...over,
});
const file = new File(["x"], "devices.csv");
const ok = (value: ImportReport): ImportReportResult => ({ ok: true, value });
const refuse = (code: string): ImportReportResult => ({ ok: false, code });
const fake = (dry: ImportReportResult[], conf: ImportReportResult) => {
  const dryRun = vi.fn(async () => dry.shift()!);
  const confirm = vi.fn(async () => conf);
  return { dryRun, confirm };
};

describe("canImport", () => {
  it("admin only", () => {
    expect(canImport("admin")).toBe(true);
    expect(canImport("manager")).toBe(false);
    expect(canImport("user")).toBe(false);
    expect(canImport(undefined)).toBe(false);
  });
});

describe("precheckFile", () => {
  it("checks the extension and the size only", () => {
    expect(precheckFile({ name: "a.csv", size: 10 })).toBeNull();
    expect(precheckFile({ name: "A.CSV", size: 10 })).toBeNull();
    expect(precheckFile({ name: "a.xlsx", size: 10 })).toBe("import_not_csv");
    expect(precheckFile({ name: "a.csv", size: DEVICE_IMPORT_LIMITS.maxBytes + 1 })).toBe(
      "import_too_large",
    );
    expect(precheckFile({ name: "a.csv", size: DEVICE_IMPORT_LIMITS.maxBytes })).toBeNull();
    expect(precheckFile({ name: "a.csv", size: 0 })).toBeNull();
  });
});

describe("canConfirm", () => {
  const withErr = report({ errors: [{ row: 2, column: "name", code: "required" }] });
  it("false with errors, false when okToImport is false, true with warnings only, false elsewhere", () => {
    const preview = (r: ImportReport): ImportState => ({
      phase: "preview",
      file,
      report: r,
      error: null,
    });
    expect(canConfirm(preview(withErr))).toBe(false);
    expect(canConfirm(preview(report({ okToImport: false })))).toBe(false);
    expect(
      canConfirm(preview(report({ warnings: [{ row: 2, column: "mac", code: "invalid" }] }))),
    ).toBe(true);
    expect(canConfirm(PICK)).toBe(false);
    expect(canConfirm({ phase: "checking", file })).toBe(false);
    expect(canConfirm({ phase: "importing", file, report: report() })).toBe(false);
    expect(canConfirm({ phase: "done", report: report() })).toBe(false);
  });
});

describe("sortIssues", () => {
  it("errors first, then warnings; by row, then column order (row-level first); keeps every issue", () => {
    const r = report({
      errors: [
        { row: 5, column: "mac", code: "invalid" },
        { row: 3, column: "type", code: "required" },
        { row: 3, column: null, code: "bad_columns" },
        { row: 3, column: "name", code: "required" },
      ],
      warnings: [
        { row: 2, column: "note", code: "no_owner" },
        { row: 2, column: "mac", code: "duplicate" },
      ],
    });
    const out = sortIssues(r);
    expect(out).toHaveLength(6);
    expect(out.map((i) => `${i.severity[0]}${i.row}${i.column}`)).toEqual([
      "e3null",
      "e3name",
      "e3type",
      "e5mac",
      "w2mac",
      "w2note",
    ]);
    expect(DEVICE_IMPORT_COLUMNS.indexOf("mac")).toBeLessThan(
      DEVICE_IMPORT_COLUMNS.indexOf("note"),
    );
  });
});

describe("issueText", () => {
  it("has copy for every error and warning code; invalid differs by severity; unknown falls back", () => {
    const errors: ImportErrorCode[] = [
      "required",
      "invalid",
      "inventory_taken",
      "inventory_repeated",
      "bad_columns",
    ];
    const warnings: ImportWarningCode[] = [
      "invalid",
      "duplicate",
      "type_not_in_catalog",
      "owner_not_found",
      "owner_ambiguous",
      "no_owner",
    ];
    for (const code of errors) expect(issueText({ severity: "error", code })).not.toBe("");
    for (const code of warnings) expect(issueText({ severity: "warning", code })).not.toBe("");
    expect(issueText({ severity: "error", code: "invalid" })).not.toBe(
      issueText({ severity: "warning", code: "invalid" }),
    );
    expect(issueText({ severity: "error", code: "nope" as ImportErrorCode })).toBe(
      devicesCopy.import.unknownIssue,
    );
  });
  it("null column reads Whole row", () => {
    expect(devicesCopy.import.wholeRow).toBe("Whole row");
  });
});

describe("dryRunStep", () => {
  it("ok goes to preview", async () => {
    const api = fake([ok(report())], ok(report()));
    const s = await dryRunStep(api, file);
    expect(s).toMatchObject({ phase: "preview", error: null });
  });
  it("whole-file refusal goes to pick with the code and no retry file", async () => {
    const api = fake([refuse("import_bad_header")], ok(report()));
    expect(await dryRunStep(api, file)).toEqual({
      phase: "pick",
      error: "import_bad_header",
      retryFile: null,
    });
  });
  it("unavailable keeps the file for Check again", async () => {
    const api = fake([refuse("unavailable")], ok(report()));
    expect(await dryRunStep(api, file)).toEqual({
      phase: "pick",
      error: "unavailable",
      retryFile: file,
    });
  });
  it("a precheck failure never calls the api", async () => {
    const api = fake([], ok(report()));
    const s = await dryRunStep(api, new File(["x"], "a.xlsx"));
    expect(s).toMatchObject({ phase: "pick", error: "import_not_csv" });
    expect(api.dryRun).not.toHaveBeenCalled();
  });
});

describe("confirmStep", () => {
  const dry = report({ summary: { create: 1, assign: 0, inventory: 1 } });
  const confirmed = report({ summary: { create: 3, assign: 1, inventory: 2 } });
  it("201 goes to done with the confirm report, not the dry-run one", async () => {
    const api = fake([], ok(confirmed));
    const s = await confirmStep(api, file, dry);
    expect(s).toEqual({ phase: "done", report: confirmed });
  });
  it("import_invalid re-runs the dry run once and keeps confirm at one call", async () => {
    const fresh = report({
      okToImport: false,
      errors: [{ row: 2, column: "name", code: "required" }],
    });
    const api = fake([ok(fresh)], refuse("import_invalid"));
    const s = await confirmStep(api, file, dry);
    expect(s).toEqual({ phase: "preview", file, report: fresh, error: "import_invalid" });
    expect(api.confirm).toHaveBeenCalledTimes(1);
    expect(api.dryRun).toHaveBeenCalledTimes(1);
  });
  it("import_invalid then a refused dry run goes to pick with that code", async () => {
    const api = fake([refuse("import_bad_csv")], refuse("import_invalid"));
    expect(await confirmStep(api, file, dry)).toEqual({
      phase: "pick",
      error: "import_bad_csv",
      retryFile: null,
    });
  });
  it("import_busy keeps the preview and the report; confirm called once", async () => {
    const api = fake([], refuse("import_busy"));
    const s = await confirmStep(api, file, dry);
    expect(s).toEqual({ phase: "preview", file, report: dry, error: "import_busy" });
    expect(api.confirm).toHaveBeenCalledTimes(1);
    expect(api.dryRun).not.toHaveBeenCalled();
  });
  it("inventory_number_taken, unavailable and not_allowed keep the preview", async () => {
    for (const code of ["inventory_number_taken", "unavailable", "not_allowed"]) {
      const s = await confirmStep(fake([], refuse(code)), file, dry);
      expect(s).toEqual({ phase: "preview", file, report: dry, error: code });
    }
  });
  it("whole-file refusals go back to pick", async () => {
    for (const code of ["import_bad_header", "import_too_large", "import_no_rows"]) {
      expect(isWholeFileRefusal(code)).toBe(true);
      const s = await confirmStep(fake([], refuse(code)), file, dry);
      expect(s).toEqual({ phase: "pick", error: code, retryFile: null });
    }
    expect(isWholeFileRefusal("import_busy")).toBe(false);
  });
});

describe("summaryNotice", () => {
  it("uses singular and plural and keeps zeros", () => {
    expect(summaryNotice(report({ summary: { create: 1, assign: 0, inventory: 1 } }))).toBe(
      "Imported 1 device: 0 assigned, 1 in the org inventory.",
    );
    expect(summaryNotice(report({ summary: { create: 3, assign: 1, inventory: 2 } }))).toBe(
      "Imported 3 devices: 1 assigned, 2 in the org inventory.",
    );
  });
});
