import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { ROOM_IMPORT_FILENAME, type RoomImportReport } from "@/lib/rooms/import";
import { filenameFromDisposition } from "../dashboard/export-api";

export type RoomImportTemplate =
  | { ok: true; blob: Blob; filename: string }
  | { ok: false; code: string };
export type RoomImportReportResult =
  | { ok: true; value: RoomImportReport }
  | { ok: false; code: string };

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

export function isRoomImportReport(body: unknown): body is RoomImportReport {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  const s = b.summary as Record<string, unknown> | null | undefined;
  return (
    typeof b.okToImport === "boolean" &&
    isCount(b.rows) &&
    Array.isArray(b.errors) &&
    typeof s === "object" &&
    s !== null &&
    isCount(s.rooms) &&
    isCount(s.seats)
  );
}

/** Room import calls (ROO-04) through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createRoomImportApi(fetcher: ApiFetch) {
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
  async function post(path: string, file: Blob): Promise<RoomImportReportResult> {
    const res = await send(path, {
      method: "POST",
      headers: { "content-type": "text/csv" },
      body: file,
    });
    if (!(res instanceof Response)) return fail(res.code);
    if (!res.ok) return fail(await errorCode(res));
    try {
      const body: unknown = await res.json();
      return isRoomImportReport(body) ? { ok: true, value: body } : fail("internal");
    } catch {
      return fail("internal");
    }
  }

  return {
    async template(): Promise<RoomImportTemplate> {
      const res = await send("/api/rooms/import/template", { method: "GET" });
      if (!(res instanceof Response)) return fail(res.code);
      if (!res.ok) return fail(await errorCode(res));
      try {
        return {
          ok: true,
          blob: await res.blob(),
          filename:
            filenameFromDisposition(res.headers.get("content-disposition")) ?? ROOM_IMPORT_FILENAME,
        };
      } catch {
        return fail("internal");
      }
    },
    dryRun: (file: Blob) => post("/api/rooms/import/dry-run", file),
    confirm: (file: Blob) => post("/api/rooms/import", file),
  };
}

export type RoomImportApi = ReturnType<typeof createRoomImportApi>;
