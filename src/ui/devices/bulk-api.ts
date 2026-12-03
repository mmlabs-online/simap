import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { BulkReport } from "@/lib/devices/bulk";
import type { AssignValue } from "@/lib/devices/types";
import { filenameFromDisposition } from "../dashboard/export-api";

export type BulkResult = { ok: true; value: BulkReport } | { ok: false; code: string };
/** One bulk call in flight, and the page refresh that follows it. */
export type BulkCall = Promise<BulkResult>;
export type BulkRefresh = Promise<unknown>;
export type BulkExport =
  | { ok: true; blob: Blob; filename: string; skipped: number }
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

export function isBulkReport(body: unknown): body is BulkReport {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  return (
    (b.action === "assign" || b.action === "take_back" || b.action === "delete") &&
    typeof b.requested === "number" &&
    Array.isArray(b.done) &&
    Array.isArray(b.skipped)
  );
}

/** Bulk device calls (DEV-14) through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createBulkApi(fetcher: ApiFetch) {
  async function post(path: string, body: unknown): Promise<Response | { code: string }> {
    try {
      return await fetcher(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return { code: e.code === "signed_out" ? "unauthenticated" : e.code };
      }
      return { code: "unavailable" };
    }
  }

  async function report(path: string, body: unknown): Promise<BulkResult> {
    const res = await post(path, body);
    if (!(res instanceof Response)) return fail(res.code);
    if (!res.ok) return fail(await errorCode(res));
    try {
      const json: unknown = await res.json();
      return isBulkReport(json) ? { ok: true, value: json } : fail("internal");
    } catch {
      return fail("internal");
    }
  }

  return {
    assign: (args: { ids: string[] } & AssignValue) => report("/api/devices/bulk/assign", args),
    takeBack: (ids: string[]) => report("/api/devices/bulk/take-back", { ids }),
    remove: (ids: string[]) => report("/api/devices/bulk/delete", { ids }),
    async exportCsv(ids: string[]): Promise<BulkExport> {
      const res = await post("/api/devices/bulk/export", { ids });
      if (!(res instanceof Response)) return fail(res.code);
      if (!res.ok) return fail(await errorCode(res));
      try {
        const n = Number(res.headers.get("x-export-skipped"));
        return {
          ok: true,
          blob: await res.blob(),
          filename:
            filenameFromDisposition(res.headers.get("content-disposition")) ?? "simap-devices.csv",
          skipped: Number.isInteger(n) && n > 0 ? n : 0,
        };
      } catch {
        return fail("internal");
      }
    },
  };
}

export type BulkApi = ReturnType<typeof createBulkApi>;
