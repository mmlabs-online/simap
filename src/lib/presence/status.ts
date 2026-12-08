import type { RoomPresenceMember } from "./types";

/** PRE-10 / D172: the fixed status keys (no free text). Order = order in the picker. */
export const PRESENCE_STATUSES = ["busy", "in_call", "chill", "need_help"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

export const isPresenceStatus = (v: unknown): v is PresenceStatus =>
  typeof v === "string" && (PRESENCE_STATUSES as readonly string[]).includes(v);

/** A stored value as a status; an old key (`meeting`, `lunch`, `focus`) or anything else reads as no status (D172). */
export const toStatus = (raw: unknown): PresenceStatus | null =>
  isPresenceStatus(raw) ? raw : null;

/** Seat id -> status for the members that have one. */
export function statusBySeat(
  members: readonly Pick<RoomPresenceMember, "seatId" | "status">[],
): Record<string, PresenceStatus> {
  const out: Record<string, PresenceStatus> = {};
  for (const m of members) if (m.status) out[m.seatId] = m.status;
  return out;
}

/** Changes when a seat's status changes (redraw key; kept apart from the member key so positions are not re-read). */
export const statusKey = (members: readonly Pick<RoomPresenceMember, "seatId" | "status">[]) =>
  members
    .filter((m) => m.status)
    .map((m) => `${m.seatId}:${m.status}`)
    .join("|");

/** The picker shows only while the member is checked in to the room that is shown. */
export const showStatusPicker = ({
  myRoomId,
  shownRoomId,
}: {
  myRoomId: string | null | undefined;
  shownRoomId: string | null | undefined;
}) => !!myRoomId && !!shownRoomId && myRoomId === shownRoomId;

export type StatusResult =
  | { ok: true }
  | { ok: false; code: "not_checked_in" | "invalid_status" | "unavailable" | string };

/** What the client does with the answer of a status request (pure, like `moveOutcome`). */
export function statusOutcome(r: StatusResult): {
  apply: boolean;
  refreshMine: boolean;
  errorCode: string | null;
} {
  if (r.ok) return { apply: true, refreshMine: false, errorCode: null };
  return { apply: false, refreshMine: r.code === "not_checked_in", errorCode: r.code };
}
