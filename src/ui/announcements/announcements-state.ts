import type { AdminAnnouncement } from "@/lib/announcements/types";
import { atLeastTier, type Tier } from "@/lib/tier";
import { apiErrorMessage } from "../copy/api";
import { announcementsCopy } from "../copy/announcements";

const copy = announcementsCopy.admin;

/** Admins open the page (the API enforces it too). */
export function canManageAnnouncements(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

/** Only the org's latest, not withdrawn announcement carries `current`; read the flag, not the position. */
export function currentOf(items: readonly AdminAnnouncement[]): AdminAnnouncement | null {
  return items.find((i) => i.current) ?? null;
}

/** The sender's display name; a sender with no member row is the D86 super-admin grant. Never the sub. */
export function senderLabel(a: Pick<AdminAnnouncement, "publishedBy">): string {
  return a.publishedBy.displayName ?? copy.senderFallback;
}

export function withdrawErrorText(code: string): string {
  if (code === "not_current") return copy.notices.notCurrent;
  if (code === "not_found") return copy.notices.gone;
  return apiErrorMessage(code);
}

export const publishErrorText = (code: string): string => apiErrorMessage(code);
