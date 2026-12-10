import { formatUsage } from "@/lib/music/format";
import type { LoungeUploadDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import { uploadGate, type GateReason, type UploadForm } from "./music-state";
import type { RoomMusicResult } from "./room-music-api";

const copy = musicCopy.lounge;

export type LoungeGateReason = GateReason | "queueFull";
export type LoungeUploadGate = { open: true } | { open: false; reason: LoungeGateReason };
export type MemberQuota = { usedBytes: number; limitBytes: number };

/** The gate of the lounge upload: busy, then a full queue, then the shared file/title/licence gate with the member quota. */
export function loungeUploadGate(
  form: UploadForm,
  ctx: { busy: boolean; quota: MemberQuota | null; full: boolean },
): LoungeUploadGate {
  if (ctx.busy) return { open: false, reason: "busy" };
  if (ctx.full) return { open: false, reason: "queueFull" };
  return uploadGate(form, {
    busy: false,
    usedBytes: ctx.quota?.usedBytes ?? 0,
    limitBytes: ctx.quota?.limitBytes ?? Number.POSITIVE_INFINITY,
  });
}

/** The hint for a closed gate: lounge wording first, then the Music page wording. */
export const loungeBlockedText = (reason: LoungeGateReason): string =>
  copy.uploadBlocked[reason] ?? musicCopy.upload.blocked[reason as GateReason];

/** "Used 12.3 MB of 100 MB". */
export function loungeQuotaText(quota: MemberQuota): string {
  const u = formatUsage(quota.usedBytes, quota.limitBytes);
  return copy.quotaUsed(u.usedMb, u.limit);
}

/** The text for a refusal code: lounge wording, then the Music page wording, then the shared API copy. */
export function loungeUploadMessage(code: string): string {
  if (Object.hasOwn(copy.uploadErrors, code)) return copy.uploadErrors[code]!;
  if (Object.hasOwn(musicCopy.errors, code)) return musicCopy.errors[code]!;
  return apiErrorMessage(code);
}

export type LoungeUploadEffects = {
  saved: { title: string } | null;
  cancelled: boolean;
  error: string | null;
  reloadLibrary: boolean;
  refresh: boolean;
  refreshPresence: boolean;
  /** The price or the balance may have changed: reload them. */
  reloadCost: boolean;
};

/** Pure input refusals: the server changed nothing and the shared state is untouched. */
const INPUT_REFUSALS = new Set([
  "licence_not_confirmed",
  "invalid_option",
  "invalid_request",
  "audio_invalid",
  "audio_too_large",
  "audio_too_long",
]);
/** Outcomes after which the library may differ (the server may have committed, or a limit moved). */
const LIBRARY_CHANGED = new Set([
  "cancelled",
  "unavailable",
  "internal",
  "drive_error",
  "member_quota",
  "library_full",
]);

/** Outcomes after which the shown price or balance may be stale (a refused charge, or the charge may have happened). */
const COST_RELOAD = new Set([
  "price_changed",
  "not_enough_points",
  "cancelled",
  "unavailable",
  "internal",
  "drive_error",
]);

/** What the panel does after an upload answered. */
export function loungeUploadEffects(result: RoomMusicResult<LoungeUploadDto>): LoungeUploadEffects {
  if (result.ok) {
    return {
      saved: { title: result.value.track.title },
      cancelled: false,
      error: null,
      reloadLibrary: true,
      refresh: true,
      refreshPresence: false,
      reloadCost: true,
    };
  }
  const { code } = result;
  const cancelled = code === "cancelled";
  return {
    saved: null,
    cancelled,
    error: cancelled ? null : loungeUploadMessage(code),
    reloadLibrary: LIBRARY_CHANGED.has(code),
    refresh: !INPUT_REFUSALS.has(code),
    refreshPresence: code === "not_checked_in" || code === "not_checked_in_here",
    reloadCost: COST_RELOAD.has(code),
  };
}
