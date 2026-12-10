import { isCanonicalUuid } from "@/lib/validate/uuid";
import type { MemberAnnouncement } from "./types";

/** A valid member announcement as a fresh object with exactly the six keys, else `undefined`. */
export function parseMemberAnnouncement(v: unknown): MemberAnnouncement | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (!isCanonicalUuid(o.id)) return undefined;
  if (typeof o.title !== "string" || typeof o.body !== "string") return undefined;
  if (typeof o.publishedAt !== "string" || typeof o.closed !== "boolean") return undefined;
  if (o.versionLabel !== null && typeof o.versionLabel !== "string") return undefined;
  return {
    id: o.id,
    title: o.title,
    versionLabel: o.versionLabel,
    body: o.body,
    publishedAt: o.publishedAt,
    closed: o.closed,
  };
}

/**
 * The `/api/me` `announcement` field in three states: key absent or malformed = `undefined` (keep what is known),
 * `null` = none, object = the current announcement. Never test the field for falsiness.
 */
export function readAnnouncementField(
  obj: Record<string, unknown>,
): MemberAnnouncement | null | undefined {
  if (!("announcement" in obj)) return undefined;
  if (obj.announcement === null) return null;
  return parseMemberAnnouncement(obj.announcement);
}

export type AnnouncementState = {
  current: MemberAnnouncement | null;
  /** Closed in this tab (or announced by another tab); wins over a later read of the same id. */
  closedIds: ReadonlySet<string>;
};

export const initialAnnouncementState = (
  read: MemberAnnouncement | null | undefined,
): AnnouncementState => ({ current: read ?? null, closedIds: new Set() });

/** `undefined` (no usable read) keeps the state. */
export const applyAnnouncementRead = (
  state: AnnouncementState,
  read: MemberAnnouncement | null | undefined,
): AnnouncementState => (read === undefined ? state : { ...state, current: read });

export const applyAnnouncementClose = (state: AnnouncementState, id: string): AnnouncementState =>
  state.closedIds.has(id) ? state : { ...state, closedIds: new Set([...state.closedIds, id]) };

/** The current announcement exists and this account has not closed it. */
export const isBannerVisible = (state: AnnouncementState): boolean =>
  state.current !== null && !state.current.closed && !state.closedIds.has(state.current.id);

/** The id of the announcement to pop up on mount (page load), or null when nothing is unclosed. */
export const announcementPopupId = (state: AnnouncementState): string | null =>
  isBannerVisible(state) ? state.current!.id : null;

/** The mount-time popup stays open only while that same announcement is still current and unclosed. */
export const isAnnouncementPopupOpen = (
  state: AnnouncementState,
  popupId: string | null,
): boolean => popupId !== null && isBannerVisible(state) && state.current?.id === popupId;
