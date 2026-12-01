import type { UploadError } from "@/lib/report/errors";
import type { UploadResult } from "./reportClient";

export type UploadStatus =
  | { state: "pending" }
  | { state: "done" }
  | { state: "failed"; error: UploadError }
  /** Skipped because an earlier image hit a stop error (429 or session); carries that error. */
  | { state: "not_sent"; error: UploadError };

export type UploadItem = { key: string; file: File; status: UploadStatus };

export const toItems = (images: readonly { key: string; file: File }[]): UploadItem[] =>
  images.map(({ key, file }) => ({ key, file, status: { state: "pending" } }));

export const needsUpload = (items: readonly UploadItem[]): boolean =>
  items.some((i) => i.status.state !== "done");

const stops = (e: UploadError) => e.kind === "rate_limited" || e.kind === "session";

/**
 * Uploads every item that is not `done`, one at a time and in order, one call each. A 429 or an ended session stops
 * the run and marks the rest `not_sent`. Used for the first run and for "Retry failed images" alike, so a retry
 * touches only what did not go through. Never rejects; never creates the report.
 */
export async function uploadImages({
  reportId,
  items,
  upload,
}: {
  reportId: string;
  items: readonly UploadItem[];
  upload: (reportId: string, file: File) => Promise<UploadResult>;
}): Promise<UploadItem[]> {
  const out: UploadItem[] = [];
  let stopped: UploadError | null = null;
  for (const item of items) {
    if (item.status.state === "done") {
      out.push(item);
    } else if (stopped) {
      out.push({ ...item, status: { state: "not_sent", error: stopped } });
    } else {
      let res: UploadResult;
      try {
        res = await upload(reportId, item.file);
      } catch {
        res = { ok: false, error: { kind: "unknown" } };
      }
      if (res.ok) out.push({ ...item, status: { state: "done" } });
      else {
        out.push({ ...item, status: { state: "failed", error: res.error } });
        if (stops(res.error)) stopped = res.error;
      }
    }
  }
  return out;
}
