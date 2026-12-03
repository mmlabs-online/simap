import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { NotificationDto } from "@/lib/notifications/types";

/** A row as the client holds it: `kind` and the entity type may be newer than this build knows. */
export type NotificationItem = Omit<NotificationDto, "kind" | "entity"> & {
  kind: string;
  entity: { type: string; id: string };
};

export type NotificationsPage = { items: NotificationItem[]; nextCursor: string | null };

export type NotificationsResult<T> = { ok: true; value: T } | { ok: false; code: string };

const isObject = (b: unknown): b is Record<string, unknown> => typeof b === "object" && b !== null;

export function isNotificationItem(b: unknown): b is NotificationItem {
  if (!isObject(b)) return false;
  const e = b.entity;
  return (
    typeof b.id === "string" &&
    typeof b.kind === "string" &&
    typeof b.createdAt === "string" &&
    isObject(e) &&
    typeof e.type === "string" &&
    typeof e.id === "string" &&
    (b.readAt === null || typeof b.readAt === "string") &&
    isObject(b.payload)
  );
}

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

/** Notification calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createNotificationsApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    init: RequestInit,
    read: (body: unknown) => T | null,
  ): Promise<NotificationsResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res));
    try {
      const value = read(await res.json());
      return value === null ? fail("internal") : { ok: true, value };
    } catch {
      return fail("internal");
    }
  }

  return {
    /** `chatMention` (D132) is 0 when an older server does not send it. */
    unreadCount: () =>
      call<{ unread: number; chatMention: number }>(
        "/api/me/notifications/unread-count",
        { method: "GET" },
        (b) => {
          if (!isObject(b)) return null;
          const n = b.unread;
          if (typeof n !== "number" || !Number.isFinite(n)) return null;
          const m = b.chatMention;
          return { unread: n, chatMention: typeof m === "number" && Number.isFinite(m) ? m : 0 };
        },
      ),
    /** D131: unread mentions of the viewer outside `excludeRoom`, and unread bell notifications. */
    unreadSummary: (excludeRoom: string | null) => {
      const q = excludeRoom ? `?excludeRoom=${encodeURIComponent(excludeRoom)}` : "";
      return call<{ mentions: number; notifications: number }>(
        `/api/me/unread-summary${q}`,
        { method: "GET" },
        (b) => {
          if (!isObject(b)) return null;
          const { mentions, notifications } = b;
          return typeof mentions === "number" &&
            Number.isFinite(mentions) &&
            typeof notifications === "number" &&
            Number.isFinite(notifications)
            ? { mentions, notifications }
            : null;
        },
      );
    },
    list: (before?: string) => {
      const q = before ? `?before=${encodeURIComponent(before)}` : "";
      return call<NotificationsPage>(`/api/me/notifications${q}`, { method: "GET" }, (b) => {
        if (!isObject(b) || !Array.isArray(b.items)) return null;
        if (b.nextCursor !== null && typeof b.nextCursor !== "string") return null;
        return { items: b.items.filter(isNotificationItem), nextCursor: b.nextCursor };
      });
    },
    markRead: (id: string) =>
      call<NotificationItem>(
        `/api/me/notifications/${encodeURIComponent(id)}/read`,
        { method: "POST" },
        (b) => (isObject(b) && isNotificationItem(b.notification) ? b.notification : null),
      ),
    markAll: () =>
      call<number>("/api/me/notifications/read-all", { method: "POST" }, (b) => {
        const n = isObject(b) ? b.updated : undefined;
        return typeof n === "number" && Number.isFinite(n) ? n : null;
      }),
  };
}

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;
