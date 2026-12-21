import type {
  NotificationKind,
  NotificationPayload,
  NotificationReason,
} from "@/lib/notifications/types";
import { cookieNumber, cookies } from "./cookies";

const seatIn = (p: NotificationPayload) =>
  p.seat && p.room ? `seat ${p.seat} in ${p.room}` : p.seat ? `seat ${p.seat}` : null;

/** The sentence for a seat event: with the seat and room when known, a generic sentence otherwise. */
const seatSentence =
  (withSeat: (s: string) => string, generic: string) => (p: NotificationPayload) => {
    const s = seatIn(p);
    return s === null ? generic : withSeat(s);
  };

const claimOf = (p: NotificationPayload) =>
  p.mission ? `Your claim for "${p.mission}"` : "Your mission claim";
const noteOf = (p: NotificationPayload) => (p.excerpt ? ` Note: "${p.excerpt}"` : "");

/** English strings for the notifications bell (D36, NTF-01). Seat and room codes are data, inserted as received. */
export const notificationsCopy = {
  bell: {
    label: (n: number) => (n > 0 ? `Notifications, ${n} unread` : "Notifications"),
  },
  announce: (n: number) => `${n} new ${n === 1 ? "notification" : "notifications"}`,
  title: "Notifications",
  markAll: "Mark all read",
  loadMore: "Load more",
  newChip: "New",
  unreadSr: "Unread",
  empty: "No notifications yet.",
  retentionHint: "Notifications are kept for 30 days.",
  loading: "Loading notifications",
  retry: "Try again",
  errors: {
    list: "Could not load your notifications.",
    markRead: "Could not mark some notifications as read.",
    markAll: "Could not mark all notifications as read.",
    loadMore: "Could not load more notifications.",
  },
  kinds: {
    seat_request_approved: seatSentence(
      (s) => `Your request for ${s} was approved.`,
      "Your seat request was approved.",
    ),
    seat_request_rejected: seatSentence(
      (s) => `Your request for ${s} was rejected.`,
      "Your seat request was rejected.",
    ),
    seat_assigned: seatSentence((s) => `You were assigned ${s}.`, "You were assigned a seat."),
    seat_released: seatSentence((s) => `Your ${s} was released.`, "Your seat was released."),
    device_transfer_waiting: () => "A device transfer is waiting for you.",
    device_return_confirmed: () => "Your device return was confirmed.",
    device_extension_approved: () => "Your device extension request was approved.",
    device_extension_rejected: () => "Your device extension request was rejected.",
    work_seat_request: () => "A seat request is waiting for your decision.",
    work_device_return: () => "A device return is waiting for your confirmation.",
    work_device_extension: () => "A device extension request is waiting for your decision.",
    device_import_assigned: (p) =>
      p.count === 1
        ? "1 device was assigned to you."
        : p.count
          ? `${p.count} devices were assigned to you.`
          : "Devices were assigned to you.",
    chat_mention: (p) => {
      const who = p.sender || "Someone";
      const where = p.room ? ` in ${p.room}` : "";
      return p.excerpt
        ? `${who} mentioned you${where}: "${p.excerpt}"`
        : `${who} mentioned you${where}.`;
    },
    points_granted: (p) =>
      p.amount
        ? `The system gave you ${cookies(p.amount)}${p.excerpt ? `: "${p.excerpt}"` : "."}`
        : "You received cookies.",
    points_reversed: (p) =>
      p.amount
        ? `${cookies(p.amount)} ${Math.abs(p.amount) === 1 ? "was" : "were"} taken back.`
        : "Some of your cookies were taken back.",
    mission_claim_approved: (p) =>
      `${claimOf(p)} was approved${p.amount ? `: you received ${cookies(p.amount)}` : ""}.${noteOf(p)}`,
    mission_claim_rejected: (p) => `${claimOf(p)} was rejected.${noteOf(p)}`,
    kudos_received: (p) =>
      `${p.sender || "Someone"} sent you a cookie${p.amount ? `: +${cookies(p.amount)}` : ""}.`,
    gift_received: (p) =>
      `${p.sender || "Someone"} gave you ${cookies(p.amount ?? 0)}${p.excerpt ? `: "${p.excerpt}"` : "."}`,
    lottery_result: (p) => {
      if (!p.drawNo || !p.number) return "Your SiLoteri draw has a result.";
      const head = `SiLoteri draw #${p.drawNo}: ${[...p.number].join(" ")}.`;
      const two = p.twoDigitAmount ?? 0;
      const total = p.amount ?? 0;
      if (total <= 0) return `${head} No win this time.`;
      if (two <= 0) return `${head} You won ${cookies(total)}!`;
      const n = p.twoDigitCount ?? 0;
      const digits = `2 digits${n > 0 ? ` on ${n} ${n === 1 ? "ticket" : "tickets"}` : ""}`;
      const jackpot = total - two;
      return jackpot > 0
        ? `${head} Jackpot +${cookieNumber(jackpot)}, ${digits} +${cookieNumber(two)}.`
        : `${head} ${digits}: +${cookies(two)}.`;
    },
  } satisfies Record<NotificationKind, (p: NotificationPayload) => string>,
  reasons: {
    room_disabled: "the room was disabled",
    room_deleted: "the room was deleted",
    member_deactivated: "the member was deactivated",
    other_request_approved: "another request for the seat was approved",
    replaced: "the seat was replaced",
    seat_deleted: "the seat was deleted",
  } satisfies Record<NotificationReason, string>,
  unknown: "You have a new notification.",
  time: {
    justNow: "Just now",
    minutes: (n: number) => `${n} min ago`,
    hours: (n: number) => `${n} h ago`,
    days: (n: number) => `${n} d ago`,
  },
} as const;
