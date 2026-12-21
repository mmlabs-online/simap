import {
  NOTIFICATION_LIMITS,
  NOTIFICATION_REASONS,
  type NotificationDto,
  type NotificationEvent,
  type NotificationKind,
  type NotificationPayload,
  type NotificationReason,
} from "./types";
import { excerpt, messageExcerpt } from "@/lib/push/payload";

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

/** DEV-08: a transfer to this member is waiting. Entity = the handoff (the device is not theirs yet). */
export function transferWaiting(memberId: string, handoffId: string): NotificationEvent {
  return {
    memberId,
    kind: "device_transfer_waiting",
    entityType: "device_handoff",
    entityId: handoffId,
    payload: {},
  };
}

/** DEV-09: this member's return was confirmed by an Admin. Entity = the handoff (the device has no owner now). */
export function returnConfirmed(memberId: string, handoffId: string): NotificationEvent {
  return {
    memberId,
    kind: "device_return_confirmed",
    entityType: "device_handoff",
    entityId: handoffId,
    payload: {},
  };
}

/** DEV-10: this member's extension request was approved or declined. Entity = the device (still theirs). */
export function extensionDecided(
  memberId: string,
  deviceId: string,
  decision: "approved" | "rejected",
): NotificationEvent {
  return {
    memberId,
    kind: decision === "approved" ? "device_extension_approved" : "device_extension_rejected",
    entityType: "device",
    entityId: deviceId,
    payload: {},
  };
}

/** NTF-01 / D126: a new seat request is waiting for a decision (one event per Manager+ recipient id). */
export function workSeatRequest(
  memberIds: readonly string[],
  requestId: string,
  ref: SeatRef,
): NotificationEvent[] {
  return memberIds.map((memberId) => ({
    memberId,
    kind: "work_seat_request",
    entityType: "seat_request",
    entityId: requestId,
    payload: payloadOf(ref),
  }));
}

/** NTF-01 / D126: a device return is waiting for an Admin to confirm (every Manager+ is told). */
export function workDeviceReturn(
  memberIds: readonly string[],
  deviceId: string,
): NotificationEvent[] {
  return memberIds.map((memberId) => ({
    memberId,
    kind: "work_device_return",
    entityType: "device",
    entityId: deviceId,
    payload: {},
  }));
}

/** NTF-01: an extension request is waiting for a decision. */
export function workDeviceExtension(
  memberIds: readonly string[],
  deviceId: string,
): NotificationEvent[] {
  return memberIds.map((memberId) => ({
    memberId,
    kind: "work_device_extension",
    entityType: "device",
    entityId: deviceId,
    payload: {},
  }));
}

/** DEV-13 / D128: one per receiving member per import. Entity = the member's first imported device; `count` = how many. Also `count` 1 for a manual DEV-07 assign (D129). */
export function deviceImportAssigned(
  memberId: string,
  deviceId: string,
  count: number,
): NotificationEvent {
  return {
    memberId,
    kind: "device_import_assigned",
    entityType: "device",
    entityId: deviceId,
    payload: { count },
  };
}

/** NTF-01 / OQ-142: a Manager+ granted points. Entity = the ledger row; payload carries the amount and the reason (`excerpt`). */
export function pointsGranted(
  memberId: string,
  ledgerId: string,
  amount: number,
  reason?: string | null,
): NotificationEvent {
  return {
    memberId,
    kind: "points_granted",
    entityType: "points",
    entityId: ledgerId,
    payload: reason ? { amount, excerpt: reason } : { amount },
  };
}

/** NTF-01 / PTS-07: a member received kudos. Entity = the ledger row; payload `{amount, sender}`, never the reason. */
export function kudosReceived(
  memberId: string,
  ledgerId: string,
  p: { amount: number; sender: string | null },
): NotificationEvent {
  const payload: NotificationPayload = { amount: p.amount };
  if (p.sender) payload.sender = [...p.sender].slice(0, SENDER_MAX).join("");
  return {
    memberId,
    kind: "kudos_received",
    entityType: "points",
    entityId: ledgerId,
    payload,
  };
}

/** NTF-01 / PTS-16: a member received a cookie gift. Entity = the recipient's ledger row; `excerpt` = the message (80 code points). */
export function giftReceived(
  memberId: string,
  ledgerId: string,
  p: { amount: number; sender: string | null; message: string | null },
): NotificationEvent {
  const payload: NotificationPayload = { amount: p.amount };
  if (p.sender) payload.sender = [...p.sender].slice(0, SENDER_MAX).join("");
  if (p.message) payload.excerpt = excerpt(p.message);
  return { memberId, kind: "gift_received", entityType: "points", entityId: ledgerId, payload };
}

/**
 * NTF-01: the result of a SiLoteri draw for one ticket holder. Entity = the draw id. `amount` (only when > 0) is the
 * member's whole prize row, jackpot share plus 2-digit part; `twoDigitCount` / `twoDigitAmount` (only when > 0) carry
 * the 2-digit part, so the jackpot share is `amount - (twoDigitAmount ?? 0)`.
 */
export function lotteryResult(
  memberId: string,
  drawId: string,
  p: {
    drawNo: number;
    number: string;
    amount: number;
    twoDigitCount?: number;
    twoDigitAmount?: number;
  },
): NotificationEvent {
  const payload: NotificationPayload = { drawNo: p.drawNo, number: p.number };
  if (p.amount > 0) payload.amount = p.amount;
  if ((p.twoDigitCount ?? 0) > 0) payload.twoDigitCount = p.twoDigitCount;
  if ((p.twoDigitAmount ?? 0) > 0) payload.twoDigitAmount = p.twoDigitAmount;
  return { memberId, kind: "lottery_result", entityType: "points", entityId: drawId, payload };
}

/** NTF-01 / OQ-142: an Admin reversed a ledger row of the member. `amount` is positive; entity = the reversal row. */
export function pointsReversed(
  memberId: string,
  reversalId: string,
  amount: number,
): NotificationEvent {
  return {
    memberId,
    kind: "points_reversed",
    entityType: "points",
    entityId: reversalId,
    payload: { amount },
  };
}

/** NTF-01 / PTS-06 / OQ-142: a Manager+ approved or rejected the member's mission claim. Entity = the claim; `amount` on approve only, `excerpt` = the decision note when given. */
export function missionClaimDecided(
  memberId: string,
  claimId: string,
  decision: "approved" | "rejected",
  ref: { mission: string; amount: number; note: string | null },
): NotificationEvent {
  const payload: NotificationPayload = { mission: ref.mission };
  if (decision === "approved") payload.amount = ref.amount;
  const note = ref.note === null ? "" : excerpt(ref.note);
  if (note !== "") payload.excerpt = note;
  return {
    memberId,
    kind: decision === "approved" ? "mission_claim_approved" : "mission_claim_rejected",
    entityType: "points",
    entityId: claimId,
    payload,
  };
}

const SENDER_MAX = 80;

/** NTF-01 / D132: a chat message mentions these members (one event per distinct id). Entity = the room; the message id is in the payload (bigint does not fit entity_id). */
export function chatMention(
  memberIds: readonly string[],
  roomId: string,
  ref: { room: string; sender: string; body: string; messageId: string; hasImage?: boolean },
): NotificationEvent[] {
  const payload: NotificationPayload = {
    room: ref.room,
    sender: [...ref.sender].slice(0, SENDER_MAX).join(""),
    excerpt: messageExcerpt(ref.body, ref.hasImage),
    messageId: ref.messageId,
  };
  return [...new Set(memberIds)].map((memberId) => ({
    memberId,
    kind: "chat_mention",
    entityType: "room",
    entityId: roomId,
    payload: { ...payload },
  }));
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
  if (typeof p.mission === "string") payload.mission = p.mission;
  if (typeof p.sender === "string") payload.sender = p.sender;
  if (typeof p.excerpt === "string") payload.excerpt = p.excerpt;
  if (typeof p.messageId === "string" && /^\d{1,19}$/.test(p.messageId)) {
    payload.messageId = p.messageId;
  }
  if (typeof p.count === "number" && Number.isInteger(p.count) && p.count > 0) {
    payload.count = p.count;
  }
  if (typeof p.amount === "number" && Number.isSafeInteger(p.amount) && p.amount > 0) {
    payload.amount = p.amount;
  }
  if (typeof p.drawNo === "number" && Number.isSafeInteger(p.drawNo) && p.drawNo >= 1) {
    payload.drawNo = p.drawNo;
  }
  if (typeof p.number === "string" && /^\d{3}$/.test(p.number)) payload.number = p.number;
  if (
    typeof p.twoDigitCount === "number" &&
    Number.isSafeInteger(p.twoDigitCount) &&
    p.twoDigitCount > 0
  ) {
    payload.twoDigitCount = p.twoDigitCount;
  }
  if (
    typeof p.twoDigitAmount === "number" &&
    Number.isSafeInteger(p.twoDigitAmount) &&
    p.twoDigitAmount > 0
  ) {
    payload.twoDigitAmount = p.twoDigitAmount;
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
