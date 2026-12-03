import { CHECKIN_PATH, deviceDetailHref } from "@/lib/nav";
import { checkinRoomHref } from "@/lib/room-switcher";
import type { NotificationPayload } from "@/lib/notifications/types";
import { notificationsCopy } from "../copy/notifications";
import { portalTabHref } from "../portal/portal-state";
import type { NotificationItem } from "./notifications-api";

export const POLL_MS = 60_000;
export const MARK_CONCURRENCY = 4;

const PORTAL = "/portal";

const isDevice = (n: Pick<NotificationItem, "entity">) => n.entity.type === "device";

/**
 * Where a row leads. The kind picks the page family (it encodes the recipient's role, so no tier gets a dead
 * link); the entity only refines device links. Seat links go to the check-in view for every tier (D108).
 * Null for a kind this build does not know: the row is text only.
 */
export function notificationHref(
  n: Pick<NotificationItem, "kind" | "entity" | "payload">,
): string | null {
  switch (n.kind) {
    case "seat_request_approved":
    case "seat_assigned": {
      const room = n.payload.room;
      if (!room) return PORTAL;
      return checkinRoomHref(CHECKIN_PATH, room, n.payload.seat || null);
    }
    case "seat_request_rejected":
    case "seat_released":
      return PORTAL;
    case "device_transfer_waiting":
    case "device_return_confirmed":
    case "device_extension_approved":
    case "device_extension_rejected":
      return isDevice(n) ? deviceDetailHref(n.entity.id) : portalTabHref(PORTAL, "devices");
    case "work_seat_request":
      return "/approvals";
    case "work_device_return":
    case "work_device_extension":
      return isDevice(n) ? deviceDetailHref(n.entity.id) : "/devices";
    default:
      return null;
  }
}

const hasKind = (kind: string): kind is keyof typeof notificationsCopy.kinds =>
  Object.hasOwn(notificationsCopy.kinds, kind);

const hasReason = (r: unknown): r is keyof typeof notificationsCopy.reasons =>
  typeof r === "string" && Object.hasOwn(notificationsCopy.reasons, r);

/** The row sentence, with the reason appended when the payload carries a known one. */
export function notificationText(n: Pick<NotificationItem, "kind" | "payload">): string {
  if (!hasKind(n.kind)) return notificationsCopy.unknown;
  const payload: NotificationPayload = n.payload ?? {};
  const sentence = notificationsCopy.kinds[n.kind](payload);
  return hasReason(payload.reason)
    ? `${sentence.replace(/\.$/, "")}, because ${notificationsCopy.reasons[payload.reason]}.`
    : sentence;
}

/** Newest first: `createdAt` desc, then `id` desc. The server sends one fixed UTC format, so string order is time order. */
function byNewest(a: NotificationItem, b: NotificationItem): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id === b.id ? 0 : a.id < b.id ? 1 : -1;
}

function upsert(prev: readonly NotificationItem[], incoming: readonly NotificationItem[]) {
  const byId = new Map(prev.map((n) => [n.id, n]));
  for (const n of incoming) byId.set(n.id, n);
  return [...byId.values()].sort(byNewest);
}

/** A refetched first page: its rows replace loaded rows with the same id; older loaded rows stay. */
export const mergeFirstPage = upsert;

/** A further page: rows already loaded are kept as they are (they may carry a local read mark). */
export function appendPage(
  prev: readonly NotificationItem[],
  page: readonly NotificationItem[],
): NotificationItem[] {
  const have = new Set(prev.map((n) => n.id));
  return [...prev, ...page.filter((n) => !have.has(n.id))].sort(byNewest);
}

/** The ids to mark read on open: shown, still unread, and not already attempted. */
export function unreadToMark(
  items: readonly NotificationItem[],
  attempted: ReadonlySet<string>,
): string[] {
  return items.filter((n) => n.readAt === null && !attempted.has(n.id)).map((n) => n.id);
}

export function markReadLocal(
  items: readonly NotificationItem[],
  ids: readonly string[],
  at: string,
): NotificationItem[] {
  const set = new Set(ids);
  return items.map((n) => (set.has(n.id) && n.readAt === null ? { ...n, readAt: at } : n));
}

/** Rollback of `markReadLocal` for ids whose request failed. */
export function markUnreadLocal(
  items: readonly NotificationItem[],
  ids: readonly string[],
): NotificationItem[] {
  const set = new Set(ids);
  return items.map((n) => (set.has(n.id) && n.readAt !== null ? { ...n, readAt: null } : n));
}

export function markAllLocal(items: readonly NotificationItem[], at: string): NotificationItem[] {
  return items.map((n) => (n.readAt === null ? { ...n, readAt: at } : n));
}

/** "Just now", "5 min ago", "3 h ago", "2 d ago"; a future instant counts as just now, an invalid string is returned as is. */
export function relativeTime(createdAt: string, now: number): string {
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return createdAt;
  const minutes = Math.floor((now - t) / 60_000);
  const { time } = notificationsCopy;
  if (minutes < 1) return time.justNow;
  if (minutes < 60) return time.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return time.hours(hours);
  return time.days(Math.floor(hours / 24));
}

const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** A stored UTC instant shown in Asia/Ho_Chi_Minh (D35), e.g. `06 Mar 2026, 00:30`. */
export function absoluteTime(createdAt: string): string {
  const d = new Date(createdAt);
  return Number.isNaN(d.getTime()) ? createdAt : TIME_FORMAT.format(d);
}

/** Count poll delay: every 60 s while the tab is visible, none while hidden. */
export function pollDelayMs(visible: boolean): number | null {
  return visible ? POLL_MS : null;
}

export function chunks<T>(ids: readonly T[], size: number = MARK_CONCURRENCY): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}
