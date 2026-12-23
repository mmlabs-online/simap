import type { BulkAction, BulkReport } from "@/lib/devices/bulk";
import type { DeviceDto } from "@/lib/devices/types";
import { apiErrorMessage } from "../copy/api";
import { devicesCopy } from "../copy/devices";

const copy = devicesCopy.bulk;

export type Snapshot = Map<string, { name: string; inventoryNumber: string }>;

/** Names of the selected devices as listed before the action, to label skipped ids afterwards. */
export function snapshotOf(items: readonly DeviceDto[], ids: ReadonlySet<string>): Snapshot {
  const map: Snapshot = new Map();
  for (const d of items) {
    if (ids.has(d.id)) map.set(d.id, { name: d.name, inventoryNumber: d.inventoryNumber });
  }
  return map;
}

export type BulkSummary = {
  action: BulkAction;
  requested: number;
  done: number;
  skipped: { id: string; name: string; inventoryNumber: string; reason: string }[];
  tone: "status" | "alert";
};

export const skipReason = (code: string, reasons: Record<string, string> = copy.reasons): string =>
  reasons[code] ?? copy.reasonFallback;

export function bulkSummary(
  report: BulkReport,
  snapshot: Snapshot,
  reasons: Record<string, string> = copy.reasons,
): BulkSummary {
  return {
    action: report.action,
    requested: report.requested,
    done: report.done.length,
    skipped: report.skipped.map((s) => {
      const known = snapshot.get(s.id);
      return {
        id: s.id,
        name: known?.name ?? s.id,
        inventoryNumber: known?.inventoryNumber ?? "—",
        reason: skipReason(s.code, reasons),
      };
    }),
    tone: report.done.length === 0 ? "alert" : "status",
  };
}

const REQUEST_REFUSALS = new Set([
  "not_allowed",
  "invalid_request",
  "bulk_empty",
  "bulk_too_many",
  "member_not_assignable",
  "invalid_recipient",
  "seat_not_yours",
  "room_disabled",
  "not_found",
  "unauthenticated",
  "forbidden",
  "member_deactivated",
  "org_maintenance",
  "org_required",
]);

export type BulkSettled =
  | { kind: "report"; report: BulkReport }
  | { kind: "error"; message: string; written: boolean; reloadMembers: boolean };

/** `written`: the request may have changed some devices, so the list is refreshed and a retry is safe. */
export function settleBulk(
  result: { ok: true; value: BulkReport } | { ok: false; code: string },
): BulkSettled {
  if (result.ok) return { kind: "report", report: result.value };
  return {
    kind: "error",
    message: apiErrorMessage(result.code),
    written: !REQUEST_REFUSALS.has(result.code),
    reloadMembers: result.code === "member_not_assignable",
  };
}

export function exportNotice(count: number, skipped: number): string {
  return skipped > 0
    ? `${copy.exported(count - skipped)} ${copy.exportSkipped(skipped)}`
    : copy.exported(count);
}
