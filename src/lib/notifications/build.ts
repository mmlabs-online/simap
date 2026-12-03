import {
  NOTIFICATION_LIMITS,
  NOTIFICATION_REASONS,
  type NotificationDto,
  type NotificationEvent,
  type NotificationKind,
  type NotificationPayload,
  type NotificationReason,
} from "./types";

type SeatRef = { seat: string; room: string };

const payloadOf = (ref: SeatRef, reason?: NotificationReason): NotificationPayload =>
  reason === undefined
    ? { seat: ref.seat, room: ref.room }
    : { seat: ref.seat, room: ref.room, reason };

/** REG-02 / ROO-03: the requester's seat request was approved or rejected. Entity = the request. */
export function requestDecided(
  memberId: string,
  requestId: string,
  decision: "approved" | "rejected",
  ref: SeatRef,
  reason?: NotificationReason,
): NotificationEvent {
  return {
    memberId,
    kind: decision === "approved" ? "seat_request_approved" : "seat_request_rejected",
    entityType: "seat_request",
    entityId: requestId,
    payload: payloadOf(ref, reason),
  };
}

/** A member's seat was assigned to them by someone else. Entity = the seat. */
export function seatAssigned(memberId: string, seatId: string, ref: SeatRef): NotificationEvent {
  return {
    memberId,
    kind: "seat_assigned",
    entityType: "seat",
    entityId: seatId,
    payload: payloadOf(ref),
  };
}

/** A member's seat was released or taken from them by someone else. Entity = the seat. */
export function seatReleased(
  memberId: string,
  seatId: string,
  ref: SeatRef,
  reason?: NotificationReason,
): NotificationEvent {
  return {
    memberId,
    kind: "seat_released",
    entityType: "seat",
    entityId: seatId,
    payload: payloadOf(ref, reason),
  };
}

/** Rolling window of `retentionDays` x 24 h before `now`; no work-date (UTC+7) rounding. */
export function retentionCutoff(now: Date): Date {
  return new Date(now.getTime() - NOTIFICATION_LIMITS.retentionDays * 24 * 60 * 60 * 1000);
}

export type NotificationCursor = { at: string; id: string };

/** `<createdAt ISO with microseconds>_<id>`; opaque to clients. */
export const encodeNotificationCursor = (c: NotificationCursor): string => `${c.at}_${c.id}`;

export type NotificationRow = {
  id: string;
  kind: NotificationKind;
  entity_type: NotificationDto["entity"]["type"];
  entity_id: string;
  payload: unknown;
  read_at: string | null;
  created_at: string;
};

/** Keeps only the known payload keys, so a stray key never reaches a client. */
export function toNotificationDto(r: NotificationRow): NotificationDto {
  const p = (typeof r.payload === "object" && r.payload !== null ? r.payload : {}) as Record<
    string,
    unknown
  >;
  const payload: NotificationPayload = {};
  if (typeof p.seat === "string") payload.seat = p.seat;
  if (typeof p.room === "string") payload.room = p.room;
  if ((NOTIFICATION_REASONS as readonly unknown[]).includes(p.reason)) {
    payload.reason = p.reason as NotificationReason;
  }
  return {
    id: r.id,
    kind: r.kind,
    entity: { type: r.entity_type, id: r.entity_id },
    payload,
    readAt: r.read_at,
    createdAt: r.created_at,
  };
}
