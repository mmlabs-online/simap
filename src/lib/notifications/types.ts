/** NTF-01 / D118: every kind the table allows. SIM-093 writes the first four; SIM-093.3 the device kinds, SIM-093.6 the work kinds, SIM-130 the chat mention. */
export const NOTIFICATION_KINDS = [
  "seat_request_approved",
  "seat_request_rejected",
  "seat_assigned",
  "seat_released",
  "device_transfer_waiting",
  "device_return_confirmed",
  "device_extension_approved",
  "device_extension_rejected",
  "work_seat_request",
  "work_device_return",
  "work_device_extension",
  "device_import_assigned",
  "chat_mention",
  "points_granted",
  "points_reversed",
  "mission_claim_approved",
  "mission_claim_rejected",
  "kudos_received",
  "lottery_result",
  "gift_received",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const NOTIFICATION_ENTITY_TYPES = [
  "seat",
  "seat_request",
  "device",
  "device_handoff",
  "room",
  "points",
] as const;
export type NotificationEntityType = (typeof NOTIFICATION_ENTITY_TYPES)[number];

/** Why a seat event happened, when it is not the plain action (payload.reason). */
export const NOTIFICATION_REASONS = [
  "room_disabled",
  "room_deleted",
  "member_deactivated",
  "other_request_approved",
  "replaced",
  "seat_deleted",
] as const;
export type NotificationReason = (typeof NOTIFICATION_REASONS)[number];

export const NOTIFICATION_LIMITS = {
  pageDefault: 20,
  pageMax: 50,
  retentionDays: 30,
  cleanupBatch: 200,
} as const;

export type NotificationPayload = {
  seat?: string;
  room?: string;
  reason?: NotificationReason;
  count?: number;
  /** chat_mention / kudos_received / gift_received: sender display name, message excerpt and chat message id (bigint as a string). */
  sender?: string;
  /** chat_mention: message excerpt; points_granted: the grant reason; gift_received: the gift message. */
  excerpt?: string;
  messageId?: string;
  /** points_granted / points_reversed / mission_claim_approved / kudos_received / gift_received / lottery_result (win only): the whole points amount, positive. */
  amount?: number;
  /** mission_claim_*: the mission title as decided (the decision note is in `excerpt`). */
  mission?: string;
  /** lottery_result: the draw number and the drawn number as three digits ("007"). */
  drawNo?: number;
  number?: string;
  /**
   * lottery_result (any-order draws): the member's `won_2` ticket count and its amount (count x the draw's 2-digit
   * prize), each present only when > 0. `amount` is the member's whole prize row, so the jackpot share is
   * `amount - (twoDigitAmount ?? 0)`.
   */
  twoDigitCount?: number;
  twoDigitAmount?: number;
};

/** One event for one recipient, before it is written. */
export type NotificationEvent = {
  memberId: string;
  kind: NotificationKind;
  entityType: NotificationEntityType;
  entityId: string;
  payload: NotificationPayload;
};

export type NotificationDto = {
  id: string;
  kind: NotificationKind;
  entity: { type: NotificationEntityType; id: string };
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
};
