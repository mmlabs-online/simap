import { CHECKIN_PATH, deviceDetailHref } from "@/lib/nav";
import { checkinRoomHref } from "@/lib/room-switcher";
import type { NotificationPayload } from "@/lib/notifications/types";
import { notificationsCopy } from "../copy/notifications";
import { portalTabHref } from "../portal/portal-state";
import type { NotificationItem } from "./notifications-api";

/** Count poll while the stream is down. */
export const POLL_MS = 60_000;
/** Safety-net count poll while the member stream is live (D93). */
export const POLL_LIVE_MS = 180_000;
export const MARK_CONCURRENCY = 4;

const PORTAL = "/portal";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      if (!room) return portalTabHref(PORTAL, "seat");
      return checkinRoomHref(CHECKIN_PATH, room, n.payload.seat || null);
    }
    case "seat_request_rejected":
    case "seat_released":
      return portalTabHref(PORTAL, "seat");
    case "device_transfer_waiting":
    case "device_return_confirmed":
    case "device_extension_approved":
    case "device_extension_rejected":
      return isDevice(n) ? deviceDetailHref(n.entity.id) : portalTabHref(PORTAL, "devices");
    case "device_import_assigned":
      return portalTabHref(PORTAL, "devices");
    case "points_granted":
    case "points_reversed":
    case "mission_claim_approved":
    case "mission_claim_rejected":
    case "kudos_received":
    case "gift_received":
    case "lottery_result":
      return "/portal?tab=points";
    case "chat_mention": {
      // The push click target (SIM-102.2): the check-in view on that room, Chat tab. A bad id falls back to check-in.
      if (n.entity.type !== "room" || !UUID.test(n.entity.id)) return CHECKIN_PATH;
      return `${CHECKIN_PATH}?roomId=${encodeURIComponent(n.entity.id)}`;
    }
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

/**
 * A refetched first page: its rows replace loaded rows with the same id; older loaded rows stay. A row in `keepRead`
 * that the server still returns unread keeps its local read mark (a mark-read request is in flight or done).
 */
export function mergeFirstPage(
  prev: readonly NotificationItem[],
  incoming: readonly NotificationItem[],
  keepRead: ReadonlySet<string> = new Set(),
): NotificationItem[] {
  const local = new Map(prev.map((n) => [n.id, n.readAt]));
  return upsert(prev, incoming).map((n) => {
    const at = local.get(n.id);
    return n.readAt === null && keepRead.has(n.id) && at != null ? { ...n, readAt: at } : n;
  });
}

/** How many notifications arrived: the server count above the shown one; 0 without a baseline. */
export function arrivalDelta(shown: number | null, server: number): number {
  return shown === null || server <= shown ? 0 : server - shown;
}

/**
 * The arrival delta plus the arrivals counter: it grows by one per refresh that saw the unread count rise (any kind,
 * not per notification). The shell re-reads the header balance on each bump, so a cookie credit runs the PTS-14
 * celebration check without a navigation (BUG-026, D189).
 */
export function countUpdate(
  shown: number | null,
  server: number,
  arrivals: number,
): { delta: number; arrivals: number } {
  const delta = arrivalDelta(shown, server);
  return { delta, arrivals: delta > 0 ? arrivals + 1 : arrivals };
}

/**
 * Defers refreshes while mark-read batches run, so a refetch cannot flip a row just marked back to unread.
 * `request()` is true when the refresh may run now; `end()` is true when the last batch ended with one deferred.
 */
export function createRefreshGate() {
  let marking = 0;
  let pending = false;
  return {
    begin() {
      marking++;
    },
    end(): boolean {
      marking = Math.max(0, marking - 1);
      if (marking > 0 || !pending) return false;
      pending = false;
      return true;
    },
    request(): boolean {
      if (marking === 0) return true;
      pending = true;
      return false;
    },
  };
}

/** Count first, then page 1 when the panel is open, so an auto-mark cannot drop the count response. */
export async function countThenFirst(
  refreshCount: () => Promise<void>,
  loadFirst: () => Promise<void>,
  isOpen: () => boolean,
): Promise<void> {
  await refreshCount();
  if (isOpen()) await loadFirst();
}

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

/** How many of `ids` are rows of `kind` in `items` (the provider's chat_mention count follows the marks). */
export function countKind(
  items: readonly NotificationItem[],
  ids: readonly string[],
  kind: string,
): number {
  const set = new Set(ids);
  return items.filter((n) => set.has(n.id) && n.kind === kind).length;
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

/** Count poll delay: 180 s while the stream is live, 60 s while it is down, none while the tab is hidden. */
export function pollDelayMs({ visible, live }: { visible: boolean; live: boolean }): number | null {
  return !visible ? null : live ? POLL_LIVE_MS : POLL_MS;
}

export function chunks<T>(ids: readonly T[], size: number = MARK_CONCURRENCY): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}
