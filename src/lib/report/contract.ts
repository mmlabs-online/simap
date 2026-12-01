/**
 * org-admin-api bug-report contract. Confirmed against org-admin-api 9c369b6 (`docs/consumers.md` "Reporting a bug",
 * `app/modules/bug_reports/{schemas,text}.py`). This is the ONLY place that holds these shapes. A correction changes
 * this file and its test.
 */
import type { TechLine } from "./tech-details";

/** Relative to the Identity base URL, which already ends in `/api/v1`. */
export const REPORT_PATHS = {
  create: "/auth/bug-reports",
  attachment: (id: string, accountId: string) =>
    `/auth/bug-reports/${encodeURIComponent(id)}/attachments?account_id=${encodeURIComponent(accountId)}`,
} as const;

/** Image rules of the attachments endpoint (one image per request; org-admin-api checks the content). */
export const IMAGE_LIMITS = {
  maxCount: 5,
  maxBytes: 5 * 1024 * 1024,
  types: ["image/png", "image/jpeg", "image/webp", "image/gif"],
} as const;

export const REPORT_TYPES = ["broken", "looks_wrong", "other"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/**
 * Lengths in code points, counted after NFC + trim. `detailsMax` is below the API's 5000 for `description` because the
 * summary, type label and technical block are folded into it too.
 */
export const REPORT_LIMITS = {
  summaryMax: 200,
  detailsMax: 4500,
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

/** Body of `POST /auth/bug-reports`; the API refuses unknown fields (422). `org_id` is not sent (BUG-009 A1). */
export type ReportBody = {
  account_id: string;
  description: string;
  page_url?: string;
  app_version?: string;
  user_agent?: string;
};

/** Fixed English labels, data for staff (not UI copy). */
const TYPE_LABELS: Record<ReportType, string> = {
  broken: "Something is broken",
  looks_wrong: "Something looks wrong",
  other: "Other",
};

/** Technical lines the API has no field for; the others go to `page_url`, `app_version` and `user_agent`. */
const FOLDED_KEYS: readonly ContextKey[] = ["viewport", "occurred_at", "tier", "error_code"];

/** Control characters the API refuses in `description` (`text.py`); `\n`, `\r` and `\t` are allowed. */
const DESCRIPTION_CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff]/gu;

/** Removes the characters the API refuses in `description` and normalises to NFC. */
export const stripControl = (s: string): string =>
  s.replace(DESCRIPTION_CONTROL, "").normalize("NFC");

/** `[type] summary`, the details, and (tech on) a "Technical details" block; at most 5000 code points. */
export function buildDescription(report: ReportInput, tech: readonly TechLine[] | null): string {
  const parts = [`[${TYPE_LABELS[report.type]}] ${report.summary}`];
  if (report.details.trim()) parts.push(report.details);
  if (tech) {
    const lines = tech
      .filter((l) => FOLDED_KEYS.includes(l.key))
      .map((l) => `${l.key}: ${l.value}`);
    parts.push(["Technical details", ...lines].join("\n"));
  }
  return stripControl(parts.join("\n\n")).trim();
}

const cutPoints = (s: string, max: number): string => Array.from(s).slice(0, max).join("");

/**
 * `tech` is `null` when "Include technical details" is off: the body then has only `account_id` and `description`.
 * Optional fields that would break the API's rules are omitted, never sent.
 */
export function toRequestBody(
  report: ReportInput,
  tech: readonly TechLine[] | null,
  accountId: string,
  pageOrigin: string,
): ReportBody {
  const body: ReportBody = {
    account_id: accountId,
    description: buildDescription(report, tech),
  };
  if (!tech) return body;
  const value = (key: ContextKey) => tech.find((l) => l.key === key)?.value;

  const path = value("page_path");
  if (path !== undefined) {
    try {
      const url = new URL(pageOrigin + path);
      if ((url.protocol === "http:" || url.protocol === "https:") && url.href.length <= 2048) {
        body.page_url = url.origin + url.pathname;
      }
    } catch {
      // not an absolute URL: omit
    }
  }
  const version = value("app_version");
  if (version !== undefined && /^[\x20-\x7e]{1,64}$/.test(version)) body.app_version = version;
  const ua = value("browser");
  if (ua !== undefined) {
    const cut = cutPoints(ua, 512);
    if (cut !== "" && !/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(cut)) body.user_agent = cut;
  }
  return body;
}

export type ReportCreated = { id: string | null };

/** Reads the 201 body `{ id, status, created_at }`. Never fails: an unreadable body gives a null id. */
export function readCreated(json: unknown): ReportCreated {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  return { id: typeof o.id === "string" && o.id.trim() ? o.id.trim() : null };
}
