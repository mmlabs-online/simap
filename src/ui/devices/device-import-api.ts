import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { DEVICE_IMPORT_FILENAME, type ImportReport } from "@/lib/devices/import";
import { filenameFromDisposition } from "../dashboard/export-api";

export type ImportTemplate =
  | { ok: true; blob: Blob; filename: string }
  | { ok: false; code: string };
export type ImportReportResult = { ok: true; value: ImportReport } | { ok: false; code: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

const isCount = (v: unknown) => typeof v === "number" && Number.isFinite(v);

export function isImportReport(body: unknown): body is ImportReport {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  const s = b.summary as Record<string, unknown> | null | undefined;
  return (
    typeof b.okToImport === "boolean" &&
    isCount(b.rows) &&
    Array.isArray(b.errors) &&
    Array.isArray(b.warnings) &&
    typeof s === "object" &&
    s !== null &&
    isCount(s.create) &&
    isCount(s.assign) &&
    isCount(s.inventory)
  );
}

/** Device import calls (DEV-13) through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createDeviceImportApi(fetcher: ApiFetch) {
  async function send(path: string, init: RequestInit): Promise<Response | { code: string }> {
    try {
      return await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return { code: e.code === "signed_out" ? "unauthenticated" : e.code };
      }
      return { code: "unavailable" };
    }
  }

  // The body is the File itself (never a stream), so `apiFetch` can re-send it once on a 401/403.
  async function post(path: string, file: Blob): Promise<ImportReportResult> {
    const res = await send(path, {
      method: "POST",
      headers: { "content-type": "text/csv" },
      body: file,
    });
    if (!(res instanceof Response)) return fail(res.code);
    if (!res.ok) return fail(await errorCode(res));
    try {
      const body: unknown = await res.json();
      return isImportReport(body) ? { ok: true, value: body } : fail("internal");
    } catch {
      return fail("internal");
    }
  }

  return {
    async template(): Promise<ImportTemplate> {
      const res = await send("/api/devices/import/template", { method: "GET" });
      if (!(res instanceof Response)) return fail(res.code);
      if (!res.ok) return fail(await errorCode(res));
      try {
        return {
          ok: true,
          blob: await res.blob(),
          filename:
            filenameFromDisposition(res.headers.get("content-disposition")) ??
            DEVICE_IMPORT_FILENAME,
        };
      } catch {
        return fail("internal");
      }
    },
    dryRun: (file: Blob) => post("/api/devices/import/dry-run", file),
    confirm: (file: Blob) => post("/api/devices/import", file),
  };
}

export type DeviceImportApi = ReturnType<typeof createDeviceImportApi>;
