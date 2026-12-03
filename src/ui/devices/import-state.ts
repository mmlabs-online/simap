import {
  DEVICE_IMPORT_COLUMNS,
  DEVICE_IMPORT_LIMITS,
  type ImportErrorCode,
  type ImportReport,
  type ImportWarningCode,
} from "@/lib/devices/import";
import { canCreate } from "@/lib/devices/rules";
import type { Tier } from "@/lib/tier";
import { devicesCopy } from "../copy/devices";
import type { ImportReportResult } from "./device-import-api";

/** The dialog's steps. State holds codes; the view maps them to copy. */
export type ImportState =
  | { phase: "pick"; error: string | null; retryFile: File | null }
  | { phase: "checking"; file: File }
  | { phase: "preview"; file: File; report: ImportReport; error: string | null }
  | { phase: "importing"; file: File; report: ImportReport }
  | { phase: "done"; report: ImportReport };

export const PICK: ImportState = { phase: "pick", error: null, retryFile: null };

/** The two calls the steps need (a fake in tests). */
export type ImportCalls = {
  dryRun: (file: File) => Promise<ImportReportResult>;
  confirm: (file: File) => Promise<ImportReportResult>;
};

/** Only an Admin imports (the server's own predicate). */
export const canImport = (tier?: Tier): boolean => tier !== undefined && canCreate(tier);

/** Confirm needs a preview with no row error. Warnings never block. */
export const canConfirm = (s: ImportState): boolean =>
  s.phase === "preview" && s.report.okToImport && s.report.errors.length === 0;

/** Saves a round trip only; the server stays the authority. Empty files go to the server. */
export function precheckFile(file: { name: string; size: number }): string | null {
  if (!/\.csv$/i.test(file.name)) return "import_not_csv";
  if (file.size > DEVICE_IMPORT_LIMITS.maxBytes) return "import_too_large";
  return null;
}

const WHOLE_FILE = new Set([
  "import_not_csv",
  "import_bad_csv",
  "import_bad_header",
  "import_no_rows",
  "import_too_many_rows",
  "import_too_large",
]);

/** A refusal of the file as a whole: only another file can fix it. */
export const isWholeFileRefusal = (code: string): boolean => WHOLE_FILE.has(code);

export type Issue =
  | { severity: "error"; row: number; column: string | null; code: ImportErrorCode }
  | { severity: "warning"; row: number; column: string | null; code: ImportWarningCode };

const columnRank = (c: string | null) =>
  c === null ? -1 : (DEVICE_IMPORT_COLUMNS as readonly string[]).indexOf(c);

/** Every issue: errors first, then warnings; each by row, then template column order (row-level first). */
export function sortIssues(report: Pick<ImportReport, "errors" | "warnings">): Issue[] {
  const all: Issue[] = [
    ...report.errors.map((i) => ({ ...i, severity: "error" as const })),
    ...report.warnings.map((i) => ({ ...i, severity: "warning" as const })),
  ];
  const sev = (i: Issue) => (i.severity === "error" ? 0 : 1);
  return all.sort(
    (a, b) => sev(a) - sev(b) || a.row - b.row || columnRank(a.column) - columnRank(b.column),
  );
}

/** Reason text of an issue; an unknown (newer) code gets the generic text. */
export function issueText(issue: Pick<Issue, "severity" | "code">): string {
  const map: Record<string, string> =
    issue.severity === "error" ? devicesCopy.import.errors : devicesCopy.import.warnings;
  return map[issue.code] ?? devicesCopy.import.unknownIssue;
}

/** Picks a file and runs the dry run (writes nothing). */
export async function dryRunStep(
  api: Pick<ImportCalls, "dryRun">,
  file: File,
): Promise<ImportState> {
  const refused = precheckFile(file);
  if (refused) return { phase: "pick", error: refused, retryFile: null };
  const res = await api.dryRun(file);
  if (res.ok) return { phase: "preview", file, report: res.value, error: null };
  return { phase: "pick", error: res.code, retryFile: isWholeFileRefusal(res.code) ? null : file };
}

/**
 * Confirms once, never retries. `import_invalid` re-runs the dry run (writes nothing) so the Admin sees the
 * current errors; other refusals keep the preview, except whole-file ones, which go back to pick.
 */
export async function confirmStep(
  api: ImportCalls,
  file: File,
  report: ImportReport,
): Promise<ImportState> {
  const res = await api.confirm(file);
  if (res.ok) return { phase: "done", report: res.value };
  if (isWholeFileRefusal(res.code)) return { phase: "pick", error: res.code, retryFile: null };
  if (res.code === "import_invalid") {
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
export const summaryNotice = (report: ImportReport): string =>
  devicesCopy.import.doneNotice(
    report.summary.create,
    report.summary.assign,
    report.summary.inventory,
  );
