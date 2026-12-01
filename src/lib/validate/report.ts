import {
  REPORT_LIMITS,
  REPORT_TYPES,
  type ReportInput,
  stripControl,
  type ReportType,
} from "@/lib/report/contract";

export type ReportFieldError =
  | "summary_required"
  | "summary_too_long"
  | "details_too_long"
  | "type_invalid";
export type ReportFieldErrors = Partial<Record<"summary" | "details" | "type", ReportFieldError>>;
export type ReportValidation =
  | { ok: true; value: ReportInput }
  | { ok: false; errors: ReportFieldErrors };

const points = (s: string): number => Array.from(s).length;

/** NFC + control characters removed + trim, length in code points against the contract limits, summary required, type in the enum. */
export function validateReport(input: {
  summary: string;
  details: string;
  type: string;
}): ReportValidation {
  const summary = stripControl(input.summary).trim();
  const details = stripControl(input.details).trim();
  const errors: ReportFieldErrors = {};
  if (summary === "") errors.summary = "summary_required";
  else if (points(summary) > REPORT_LIMITS.summaryMax) errors.summary = "summary_too_long";
  if (points(details) > REPORT_LIMITS.detailsMax) errors.details = "details_too_long";
  if (!(REPORT_TYPES as readonly string[]).includes(input.type)) errors.type = "type_invalid";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { summary, details, type: input.type as ReportType } };
}
