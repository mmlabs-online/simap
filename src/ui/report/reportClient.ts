import {
  REPORT_PATHS,
  readCreated,
  type ReportBody,
  type ReportCreated,
} from "@/lib/report/contract";
import {
  networkReportError,
  networkUploadError,
  reportErrorFrom,
  uploadErrorFrom,
  type ReportError,
  type UploadError,
} from "@/lib/report/errors";

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type CreateResult = { ok: true; created: ReportCreated } | { ok: false; error: ReportError };

export type UploadResult = { ok: true } | { ok: false; error: UploadError };

export type ReportClient = {
  create: (body: ReportBody) => Promise<CreateResult>;
  upload: (reportId: string, accountId: string, file: File) => Promise<UploadResult>;
};

const CREATE_TIMEOUT_MS = 15000;
const UPLOAD_TIMEOUT_MS = 60000;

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
    /** One image, raw body; the browser sets `Content-Length`. Same rules as `create`: never throws, retries or logs. */
    async upload(reportId, accountId, file) {
      let res: Response;
      try {
        res = await fetchFn(baseUrl + REPORT_PATHS.attachment(reportId, accountId), {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": file.type, "X-MM-App": app },
          body: file,
          cache: "no-store",
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        });
      } catch {
        return { ok: false, error: networkUploadError() };
      }
      if (res.status !== 201) return { ok: false, error: uploadErrorFrom(res.status, res.headers) };
      return { ok: true };
    },
  };
}
