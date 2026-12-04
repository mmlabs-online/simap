import type { BulkAction, BulkReport } from "@/lib/devices/bulk";
import type { DeviceDto } from "@/lib/devices/types";
import { apiErrorMessage } from "../copy/api";
import { devicesCopy } from "../copy/devices";
import type { DevicesResult } from "./devices-api";

const copy = devicesCopy.bulk;

export type BulkKind = Exclude<BulkAction, "assign">;

export type BulkResultView = {
  action: BulkKind;
  tone: "status" | "error";
  headline: string;
  skipped: { id: string; name: string; inventoryNumber: string; reason: string }[];
};

export type BulkSettled =
  | { kind: "report"; view: BulkResultView }
  | { kind: "error"; message: string; refresh: boolean };

/** Request refusals that wrote nothing: the list needs no refresh. */
const CLEAR_REFUSALS: readonly string[] = [
  "invalid_request",
  "bulk_empty",
  "bulk_too_many",
  "not_allowed",
  "member_not_assignable",
];

export function skipReason(action: BulkKind, code: string): string {
  return copy.skip[action][code] ?? copy.skip.common[code] ?? copy.skip.unknown;
}

/** `before` is the list as it was when the action started (names of devices that may be gone now). */
export function settleBulk(
  action: BulkKind,
  result: DevicesResult<BulkReport>,
  before: readonly DeviceDto[],
): BulkSettled {
  if (!result.ok) {
    return {
      kind: "error",
      message: apiErrorMessage(result.code),
      refresh: !CLEAR_REFUSALS.includes(result.code),
    };
  }
  const { done, requested, skipped } = result.value;
  const byId = new Map(before.map((d) => [d.id, d]));
  return {
    kind: "report",
    view: {
      action,
      tone: done.length === 0 ? "error" : "status",
      headline: copy.done[action](done.length, requested),
      skipped: skipped.map((s) => {
        const d = byId.get(s.id);
        return {
          id: s.id,
          name: d?.name ?? copy.unknownDevice,
          inventoryNumber: d?.inventoryNumber ?? devicesCopy.details.none,
          reason: skipReason(action, s.code),
        };
      }),
    },
  };
}

export function exportNotice(skipped: number): { tone: "status"; text: string } {
  return { tone: "status", text: skipped > 0 ? copy.exportSkipped(skipped) : copy.exportSaved };
}
