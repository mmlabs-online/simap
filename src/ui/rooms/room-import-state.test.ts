import { describe, expect, it, vi } from "vitest";
import {
  ROOM_IMPORT_COLUMNS,
  ROOM_IMPORT_LIMITS,
  canImportRooms,
  type RoomImportErrorCode,
  type RoomImportReport,
} from "@/lib/rooms/import";
import { apiErrorMessage } from "../copy/api";
import { importCopy } from "../copy/import";
import type { RoomImportReportResult } from "./room-import-api";
import {
  PICK,
  canConfirm,
  confirmStep,
  dryRunStep,
  isWholeFileRefusal,
  issueText,
  precheckFile,
  roomImportErrorMessage,
  sortIssues,
  summaryNotice,
  type RoomImportState,
} from "./room-import-state";

const report = (over: Partial<RoomImportReport> = {}): RoomImportReport => ({
  okToImport: true,
  rows: 3,
  errors: [],
  summary: { rooms: 3, seats: 12 },
  ...over,
});
const file = new File(["x"], "rooms.csv");
const ok = (value: RoomImportReport): RoomImportReportResult => ({ ok: true, value });
const refuse = (code: string): RoomImportReportResult => ({ ok: false, code });
const fake = (dry: RoomImportReportResult[], conf: RoomImportReportResult) => ({
  dryRun: vi.fn(async () => dry.shift()!),
  confirm: vi.fn(async () => conf),
});
const withErr = report({
  okToImport: false,
  errors: [{ row: 2, column: "code", code: "code_taken" }],
});

describe("canImportRooms gate", () => {
  it("admin only", () => {
    expect(canImportRooms("admin")).toBe(true);
    expect(canImportRooms("manager")).toBe(false);
    expect(canImportRooms("user")).toBe(false);
  });
});

describe("canConfirm", () => {
  it("true only for a clean preview", () => {
    const preview = (r: RoomImportReport): RoomImportState => ({
      phase: "preview",
      file,
      report: r,
      error: null,
    });
    expect(canConfirm(preview(report()))).toBe(true);
    expect(canConfirm(preview(report({ okToImport: false })))).toBe(false);
    expect(canConfirm(preview(withErr))).toBe(false);
    expect(canConfirm(PICK)).toBe(false);
    expect(canConfirm({ phase: "checking", file })).toBe(false);
    expect(canConfirm({ phase: "importing", file, report: report() })).toBe(false);
    expect(canConfirm({ phase: "done", report: report() })).toBe(false);
  });
});

describe("precheckFile", () => {
  it("checks the extension and the size only", () => {
    expect(precheckFile({ name: "a.txt", size: 10 })).toBe("import_not_csv");
    expect(precheckFile({ name: "A.CSV", size: 10 })).toBeNull();
    expect(precheckFile({ name: "a.csv", size: ROOM_IMPORT_LIMITS.maxBytes + 1 })).toBe(
      "import_too_large",
    );
    expect(precheckFile({ name: "a.csv", size: 0 })).toBeNull();
  });
});

describe("isWholeFileRefusal", () => {
  it("whole-file codes true; row-level and transient codes false", () => {
    for (const c of [
      "import_not_csv",
      "import_bad_csv",
      "import_bad_header",
      "import_no_rows",
      "import_too_many_rows",
      "import_too_many_seats",
      "import_too_large",
    ])
      expect(isWholeFileRefusal(c)).toBe(true);
    for (const c of ["import_busy", "import_invalid", "room_code_taken", "unavailable"])
      expect(isWholeFileRefusal(c)).toBe(false);
  });
});

describe("sortIssues", () => {
  it("by row, then template column order, row-level first", () => {
    const out = sortIssues({
      errors: [
        { row: 5, column: "seats", code: "invalid" },
        { row: 3, column: "name", code: "required" },
        { row: 3, column: null, code: "bad_columns" },
        { row: 3, column: "code", code: "required" },
      ],
    });
    expect(out.map((i) => `${i.row}${i.column}`)).toEqual(["3null", "3code", "3name", "5seats"]);
    expect(ROOM_IMPORT_COLUMNS.indexOf("code")).toBeLessThan(ROOM_IMPORT_COLUMNS.indexOf("name"));
  });
});

describe("issueText", () => {
  it("has copy for every code; unknown falls back", () => {
    const codes: RoomImportErrorCode[] = [
      "required",
      "invalid",
      "code_repeated",
      "code_taken",
      "bad_columns",
    ];
    for (const code of codes) expect(issueText({ code })).toBe(importCopy.errors[code]);
    expect(issueText({ code: "nope" as RoomImportErrorCode })).toBe(importCopy.unknownIssue);
  });
});

describe("roomImportErrorMessage", () => {
  it("overrides the two device-worded codes and falls back to the shared text", () => {
    expect(roomImportErrorMessage("import_no_rows")).toBe(importCopy.refusals.import_no_rows);
    expect(roomImportErrorMessage("import_busy")).toBe(importCopy.refusals.import_busy);
    expect(roomImportErrorMessage("import_no_rows")).not.toBe(apiErrorMessage("import_no_rows"));
    for (const c of ["import_bad_header", "room_code_taken", "unavailable"])
      expect(roomImportErrorMessage(c)).toBe(apiErrorMessage(c));
  });
});

describe("dryRunStep", () => {
  it("a precheck failure never calls the api", async () => {
    const api = fake([], ok(report()));
    expect(await dryRunStep(api, new File(["x"], "a.txt"))).toEqual({
      phase: "pick",
      error: "import_not_csv",
      retryFile: null,
    });
    expect(api.dryRun).not.toHaveBeenCalled();
  });
  it("ok goes to preview", async () => {
    expect(await dryRunStep(fake([ok(report())], ok(report())), file)).toMatchObject({
      phase: "preview",
      error: null,
    });
  });
  it("whole-file refusal has no retry file; unavailable keeps it", async () => {
    expect(await dryRunStep(fake([refuse("import_bad_header")], ok(report())), file)).toEqual({
      phase: "pick",
      error: "import_bad_header",
      retryFile: null,
    });
    expect(await dryRunStep(fake([refuse("unavailable")], ok(report())), file)).toEqual({
      phase: "pick",
      error: "unavailable",
      retryFile: file,
    });
  });
});

describe("confirmStep", () => {
  const dry = report({ summary: { rooms: 1, seats: 2 } });
  it("success goes to done with the confirm report; confirm called once", async () => {
    const confirmed = report();
    const api = fake([], ok(confirmed));
    expect(await confirmStep(api, file, dry)).toEqual({ phase: "done", report: confirmed });
    expect(api.confirm).toHaveBeenCalledTimes(1);
  });
  it("import_invalid re-runs the dry run once; confirm is not retried", async () => {
    const api = fake([ok(withErr)], refuse("import_invalid"));
    expect(await confirmStep(api, file, dry)).toEqual({
      phase: "preview",
      file,
      report: withErr,
      error: "import_invalid",
    });
    expect(api.confirm).toHaveBeenCalledTimes(1);
    expect(api.dryRun).toHaveBeenCalledTimes(1);
  });
  it("room_code_taken re-runs the dry run once; confirm is not retried", async () => {
    const api = fake([ok(withErr)], refuse("room_code_taken"));
    expect(await confirmStep(api, file, dry)).toEqual({
      phase: "preview",
      file,
      report: withErr,
      error: "room_code_taken",
    });
    expect(api.confirm).toHaveBeenCalledTimes(1);
    expect(api.dryRun).toHaveBeenCalledTimes(1);
  });
  it("a refused re-check goes to pick", async () => {
    expect(
      await confirmStep(fake([refuse("import_bad_csv")], refuse("import_invalid")), file, dry),
    ).toEqual({ phase: "pick", error: "import_bad_csv", retryFile: null });
  });
  it("import_busy and unavailable keep the preview with the old report", async () => {
    for (const code of ["import_busy", "unavailable"]) {
      const api = fake([], refuse(code));
      expect(await confirmStep(api, file, dry)).toEqual({
        phase: "preview",
        file,
        report: dry,
        error: code,
      });
      expect(api.dryRun).not.toHaveBeenCalled();
    }
  });
  it("whole-file refusals go to pick", async () => {
    expect(await confirmStep(fake([], refuse("import_too_many_seats")), file, dry)).toEqual({
      phase: "pick",
      error: "import_too_many_seats",
      retryFile: null,
    });
  });
});

describe("summaryNotice", () => {
  it("singular and plural", () => {
    expect(summaryNotice(report({ summary: { rooms: 1, seats: 1 } }))).toBe(
      "Imported 1 room with 1 seat.",
    );
    expect(summaryNotice(report({ summary: { rooms: 3, seats: 12 } }))).toBe(
      "Imported 3 rooms with 12 seats.",
    );
  });
});
