/**
 * Assumed org-admin-api bug-report contract (SIM-079.1 plan A1-A5). This is the ONLY place that holds these shapes.
 * Assumed; confirm against org-admin-api docs/consumers.md. A correction changes this file and its test.
 */
import type { TechLine } from "./tech-details";

/** Relative to the Identity base URL, which already ends in `/api/v1`. */
export const REPORT_PATHS = {
  create: "/auth/bug-reports",
  attachment: (id: string) => `/auth/bug-reports/${encodeURIComponent(id)}/attachments`,
} as const;

/** Image rules of the attachments endpoint (one image per request; org-admin-api checks the content). */
export const IMAGE_LIMITS = {
  maxCount: 5,
  maxBytes: 5 * 1024 * 1024,
  types: ["image/png", "image/jpeg", "image/webp", "image/gif"],
} as const;

export const REPORT_TYPES = ["broken", "looks_wrong", "other"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** Lengths in code points, counted after NFC + trim (A4). */
export const REPORT_LIMITS = {
  summaryMax: 200,
  detailsMax: 5000,
  contextValueMax: 500,
} as const;

/** Keys of the `context` object, in display order (A1). */
export const CONTEXT_KEYS = [
  "page_path",
  "app_version",
  "browser",
  "viewport",
  "occurred_at",
  "tier",
  "error_code",
] as const;
export type ContextKey = (typeof CONTEXT_KEYS)[number];

export type ReportInput = { summary: string; details: string; type: ReportType };

export type ReportBody = {
  summary: string;
  details: string;
  type: ReportType;
  context?: Record<string, string>;
  account_id?: string;
};

/** `tech` is `null` when "Include technical details" is off: the body then has no `context`. */
export function toRequestBody(
  report: ReportInput,
  tech: readonly TechLine[] | null,
  accountId: string | null,
): ReportBody {
  const body: ReportBody = { summary: report.summary, details: report.details, type: report.type };
  if (tech) body.context = Object.fromEntries(tech.map((l) => [l.key, l.value]));
  if (accountId) body.account_id = accountId;
  return body;
}

export type ReportCreated = { id: string | null; reference: string | null };

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Reads the 201 body (A2). Never fails: an unreadable body gives nulls. */
export function readCreated(json: unknown): ReportCreated {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  return { id: str(o.id), reference: str(o.reference) };
}
