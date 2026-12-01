import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { ChatListResponse, ChatMarkReadResponse } from "@/lib/chat/types";

export type ChatResult<T> = { ok: true; value: T } | { ok: false; code: string };

export type ChatMe = { memberId: string | null; access: "member" | "super_admin" };

export type ChatListQuery = { before?: string; after?: string; deletedAfter?: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });
const isObject = (b: unknown): b is Record<string, unknown> => typeof b === "object" && b !== null;

async function failure(res: Response) {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return fail(typeof code === "string" ? code : "internal");
  } catch {
    return fail("internal");
  }
}

function listOf(b: unknown): ChatResult<ChatListResponse> {
  return isObject(b) &&
    typeof b.roomId === "string" &&
    Array.isArray(b.messages) &&
    Array.isArray(b.deletedIds) &&
    typeof b.hasMore === "boolean" &&
    typeof b.canPost === "boolean" &&
    typeof b.deletedCursor === "string" &&
    typeof b.unread === "number" &&
    (b.lastReadId === null || typeof b.lastReadId === "string")
    ? { ok: true, value: b as unknown as ChatListResponse }
    : fail("internal");
}

/**
 * Chat calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. Only reads and
 * the idempotent `/read` are sent, so the single `apiFetch` re-send on 401/403 is safe (R7). No call retries itself.
 */
export function createChatApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    init: RequestInit,
    read: (body: unknown) => ChatResult<T>,
  ): Promise<ChatResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return failure(res);
    try {
      return read(await res.json());
    } catch {
      return fail("internal");
    }
  }

  return {
    /** Own member id (null for a super-admin without a member row) and how the tier was granted. */
    me: () =>
      call<ChatMe>("/api/me", { method: "GET" }, (b) => {
        if (!isObject(b) || (b.access !== "member" && b.access !== "super_admin")) {
          return fail("internal");
        }
        const id = isObject(b.member) && typeof b.member.id === "string" ? b.member.id : null;
        return { ok: true, value: { memberId: id, access: b.access } };
      }),
    list: (roomId: string, q: ChatListQuery = {}) => {
      const params = new URLSearchParams();
      if (q.before !== undefined) params.set("before", q.before);
      if (q.after !== undefined) params.set("after", q.after);
      if (q.deletedAfter !== undefined) params.set("deletedAfter", q.deletedAfter);
      const qs = params.toString();
      return call<ChatListResponse>(
        `/api/rooms/${encodeURIComponent(roomId)}/chat${qs ? `?${qs}` : ""}`,
        { method: "GET" },
        listOf,
      );
    },
    markRead: (roomId: string, lastReadId: string) =>
      call<ChatMarkReadResponse>(
        `/api/rooms/${encodeURIComponent(roomId)}/chat/read`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lastReadId }),
        },
        (b) =>
          isObject(b) &&
          typeof b.unread === "number" &&
          (b.lastReadId === null || typeof b.lastReadId === "string")
            ? { ok: true, value: b as unknown as ChatMarkReadResponse }
            : fail("internal"),
      ),
  };
}

export type ChatApi = ReturnType<typeof createChatApi>;
