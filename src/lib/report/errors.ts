export type ReportErrorKind =
  | "session"
  | "email_unverified"
  | "not_member"
  | "forbidden"
  | "invalid"
  | "rate_limited"
  | "network"
  | "unknown";

export type ReportError = { kind: ReportErrorKind; retryAfterSeconds?: number };

const RETRY_MAX_SECONDS = 86400;

function retryAfter(headers: Headers | null): number | undefined {
  const raw = headers?.get("Retry-After")?.trim();
  if (!raw || !/^\d{1,9}$/.test(raw)) return undefined;
  const n = Number(raw);
  return n > 0 ? Math.min(n, RETRY_MAX_SECONDS) : undefined;
}

/** Maps by HTTP status first; the body only picks the 403 sub-kind. Never reads or returns server text. */
export function reportErrorFrom(
  status: number,
  headers: Headers | null,
  json: unknown,
): ReportError {
  if (status === 401) return { kind: "session" };
  if (status === 403) {
    const code = (json as { error?: { code?: unknown } } | null)?.error?.code;
    if (code === "email_unverified") return { kind: "email_unverified" };
    if (code === "not_member") return { kind: "not_member" };
    return { kind: "forbidden" };
  }
  if (status === 422) return { kind: "invalid" };
  if (status === 429) {
    const wait = retryAfter(headers);
    return wait === undefined
      ? { kind: "rate_limited" }
      : { kind: "rate_limited", retryAfterSeconds: wait };
  }
  return { kind: "unknown" };
}

export const networkReportError = (): ReportError => ({ kind: "network" });
