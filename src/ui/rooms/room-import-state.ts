import {
  ROOM_IMPORT_COLUMNS,
  ROOM_IMPORT_LIMITS,
  type RoomImportErrorCode,
  type RoomImportReport,
} from "@/lib/rooms/import";
import { apiErrorMessage } from "../copy/api";
import { importCopy } from "../copy/import";
import type { RoomImportReportResult } from "./room-import-api";

/** The dialog's steps. State holds codes; the view maps them to copy. */
export type RoomImportState =
  | { phase: "pick"; error: string | null; retryFile: File | null }
  | { phase: "checking"; file: File }
  | { phase: "preview"; file: File; report: RoomImportReport; error: string | null }
  | { phase: "importing"; file: File; report: RoomImportReport }
  | { phase: "done"; report: RoomImportReport };

export const PICK: RoomImportState = { phase: "pick", error: null, retryFile: null };

/** The two calls the steps need (a fake in tests). */
export type RoomImportCalls = {
  dryRun: (file: File) => Promise<RoomImportReportResult>;
  confirm: (file: File) => Promise<RoomImportReportResult>;
};

/** Confirm needs a preview with no row error. */
export const canConfirm = (s: RoomImportState): boolean =>
  s.phase === "preview" && s.report.okToImport && s.report.errors.length === 0;

/** Saves a round trip only; the server stays the authority. Empty files go to the server. */
export function precheckFile(file: { name: string; size: number }): string | null {
  if (!/\.csv$/i.test(file.name)) return "import_not_csv";
  if (file.size > ROOM_IMPORT_LIMITS.maxBytes) return "import_too_large";
  return null;
}

const WHOLE_FILE = new Set([
  "import_not_csv",
  "import_bad_csv",
  "import_bad_header",
  "import_no_rows",
  "import_too_many_rows",
  "import_too_many_seats",
  "import_too_large",
]);

/** A refusal of the file as a whole: only another file can fix it. */
export const isWholeFileRefusal = (code: string): boolean => WHOLE_FILE.has(code);

export type RoomIssue = { row: number; column: string | null; code: RoomImportErrorCode };

const columnRank = (c: string | null) =>
  c === null ? -1 : (ROOM_IMPORT_COLUMNS as readonly string[]).indexOf(c);

/** Every error by row, then template column order (row-level first). */
export function sortIssues(report: Pick<RoomImportReport, "errors">): RoomIssue[] {
  return [...report.errors].sort(
    (a, b) => a.row - b.row || columnRank(a.column) - columnRank(b.column),
  );
}

/** Reason text of an issue; an unknown (newer) code gets the generic text. */
export function issueText(issue: Pick<RoomIssue, "code">): string {
  const map: Record<string, string> = importCopy.errors;
  return map[issue.code] ?? importCopy.unknownIssue;
}

/** Room wording for the two shared codes worded for devices in `api.ts`; everything else is the shared text. */
export const roomImportErrorMessage = (code: string): string =>
  importCopy.refusals[code] ?? apiErrorMessage(code);

/** Picks a file and runs the dry run (writes nothing). */
export async function dryRunStep(
  api: Pick<RoomImportCalls, "dryRun">,
  file: File,
): Promise<RoomImportState> {
  const refused = precheckFile(file);
  if (refused) return { phase: "pick", error: refused, retryFile: null };
  const res = await api.dryRun(file);
  if (res.ok) return { phase: "preview", file, report: res.value, error: null };
  return { phase: "pick", error: res.code, retryFile: isWholeFileRefusal(res.code) ? null : file };
}

/**
 * Confirms once, never retries (R7). `import_invalid` and `room_code_taken` mean the data changed since the
 * check, so the dry run is re-run (writes nothing) and the Admin sees the current errors; other refusals keep
 * the preview, except whole-file ones, which go back to pick.
 */
export async function confirmStep(
  api: RoomImportCalls,
  file: File,
  report: RoomImportReport,
): Promise<RoomImportState> {
  const res = await api.confirm(file);
  if (res.ok) return { phase: "done", report: res.value };
  if (isWholeFileRefusal(res.code)) return { phase: "pick", error: res.code, retryFile: null };
  if (res.code === "import_invalid" || res.code === "room_code_taken") {
    const again = await api.dryRun(file);
    if (again.ok) return { phase: "preview", file, report: again.value, error: res.code };
    return {
      phase: "pick",
      error: again.code,
      retryFile: isWholeFileRefusal(again.code) ? null : file,
    };
  }
  return { phase: "preview", file, report, error: res.code };
}

/** The page notice after a successful import. */
export const summaryNotice = (report: RoomImportReport): string =>
  importCopy.doneNotice(report.summary.rooms, report.summary.seats);
