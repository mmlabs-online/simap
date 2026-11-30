import {
  REPORT_PATHS,
  readCreated,
  type ReportBody,
  type ReportCreated,
} from "@/lib/report/contract";
import { networkReportError, reportErrorFrom, type ReportError } from "@/lib/report/errors";

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type CreateResult = { ok: true; created: ReportCreated } | { ok: false; error: ReportError };

export type ReportClient = { create: (body: ReportBody) => Promise<CreateResult> };

const CREATE_TIMEOUT_MS = 15000;

/**
 * The browser's call to org-admin-api (D90): Identity session cookie + `X-MM-App`, no bearer. Never throws, never
 * retries (a retry could file the report twice), never logs. Not routed through `apiFetch`, whose 401 resend would
 * repeat a write.
 */
export function createReportClient({
  baseUrl,
  app,
  fetchFn = (...a) => fetch(...a),
}: {
  baseUrl: string;
  app: string;
  fetchFn?: FetchFn;
}): ReportClient {
  return {
    async create(body) {
      let res: Response;
      try {
        res = await fetchFn(baseUrl + REPORT_PATHS.create, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-MM-App": app },
          body: JSON.stringify(body),
          cache: "no-store",
          signal: AbortSignal.timeout(CREATE_TIMEOUT_MS),
        });
      } catch {
        return { ok: false, error: networkReportError() };
      }
      let json: unknown = null;
      try {
        json = await res.json();
      } catch {
        json = null;
      }
      if (!res.ok) return { ok: false, error: reportErrorFrom(res.status, res.headers, json) };
      return { ok: true, created: readCreated(json) };
    },
  };
}
