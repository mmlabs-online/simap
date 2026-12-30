import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { parseRetryAfter } from "@/lib/chat/composer";
import type { ChatMuteState } from "@/lib/chat/mute";
import { CHAT_CHECK_HEADER } from "@/lib/chat/post-token";
import type { MentionRange } from "@/lib/chat/mentions";
import type {
  ChatListResponse,
  ChatMarkReadResponse,
  ChatMessageDto,
  MentionableMember,
} from "@/lib/chat/types";

/** `retryAfterS` is set only on a 429 (seconds, from `Retry-After`). */
export type ChatResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; retryAfterS?: number };

export type ChatMe = { memberId: string | null; access: "member" | "super_admin" };

export type ChatListQuery = {
  before?: string;
  after?: string;
  deletedAfter?: string;
  limit?: number;
};

const fail = (code: string): { ok: false; code: string; retryAfterS?: number } => ({
  ok: false,
  code,
});
const checkHeader = (token: string | null): Record<string, string> =>
  token === null ? {} : { [CHAT_CHECK_HEADER]: token };
const isObject = (b: unknown): b is Record<string, unknown> => typeof b === "object" && b !== null;

async function failure(res: Response) {
  let code = "internal";
  try {
    const c = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    if (typeof c === "string") code = c;
  } catch {
    // keep "internal"
  }
  const out = fail(code);
  if (res.status === 429) out.retryAfterS = parseRetryAfter(res.headers.get("retry-after"));
  return out;
}

function messageOf(b: unknown): ChatResult<{ message: ChatMessageDto }> {
  return isObject(b) && isObject(b.message) && typeof b.message.id === "string"
    ? { ok: true, value: { message: b.message as unknown as ChatMessageDto } }
    : fail("internal");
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

function muteOf(b: unknown): ChatResult<{ mute: ChatMuteState }> {
  const m = isObject(b) ? b.mute : null;
  return isObject(m) &&
    Array.isArray(m.votes) &&
    Array.isArray(m.muted) &&
    (m.mine === null || isObject(m.mine))
    ? { ok: true, value: { mute: m as unknown as ChatMuteState } }
    : fail("internal");
}

/**
 * Chat calls through the one bearer `apiFetch`. Every method resolves to a result and never throws.
 * No call retries itself. POST and DELETE are not idempotent; the single `apiFetch` re-send on 401/403 is safe only
 * because the chat routes return auth codes from `withAuth` before any side effect, and domain refusals as
 * 404/422/429 (R7).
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
      if (q.limit !== undefined) params.set("limit", String(q.limit));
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
    post: (
      roomId: string,
      body: string,
      mentions: readonly MentionRange[] = [],
      token: string | null = null,
    ) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/chat`,
        {
          method: "POST",
          headers: { "content-type": "application/json", ...checkHeader(token) },
          body: JSON.stringify(mentions.length > 0 ? { body, mentions } : { body }),
        },
        messageOf,
      ),
    /**
     * Posts a prepared image as its own message. A re-send with the same `requestId` returns the stored message (200).
     * The `apiFetch` re-send on 401/403 repeats the same body and request id, which is safe by R7 (auth codes come from
     * `withAuth` before any write).
     */
    postImage: (
      roomId: string,
      bytes: Uint8Array,
      mime: string,
      requestId: string,
      token: string | null = null,
    ) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/chat/images?requestId=${encodeURIComponent(requestId)}`,
        {
          method: "POST",
          headers: { "content-type": mime, ...checkHeader(token) },
          body: bytes as Uint8Array<ArrayBuffer>,
        },
        messageOf,
      ),
    /** The bytes of an image message, or null when it is gone or not a PNG or JPEG. Never throws. */
    image: async (roomId: string, messageId: string): Promise<Blob | null> => {
      try {
        const res = await fetcher(
          `/api/rooms/${encodeURIComponent(roomId)}/chat/images/${encodeURIComponent(messageId)}`,
          { method: "GET" },
        );
        if (!res.ok) return null;
        const blob = await res.blob();
        return blob.type.startsWith("image/png") || blob.type.startsWith("image/jpeg")
          ? blob
          : null;
      } catch {
        return null;
      }
    },
    /** Active members of the org for @ suggestions (`q` is the text after the "@"). */
    mentionable: (q: string, signal?: AbortSignal) =>
      call<MentionableMember[]>(
        `/api/chat/mentionable${q === "" ? "" : `?q=${encodeURIComponent(q)}`}`,
        { method: "GET", signal },
        (b) =>
          isObject(b) &&
          Array.isArray(b.members) &&
          b.members.every(
            (m) => isObject(m) && typeof m.id === "string" && typeof m.displayName === "string",
          )
            ? { ok: true, value: b.members as MentionableMember[] }
            : fail("internal"),
      ),
    remove: (roomId: string, messageId: string) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/chat/${encodeURIComponent(messageId)}`,
        { method: "DELETE" },
        messageOf,
      ),
    /** Starts a vote to mute the author of a message, or agrees to the open one (PRE-08). A repeat changes nothing. */
    startMuteVote: (roomId: string, messageId: string) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/chat/mute-votes`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messageId }),
        },
        muteOf,
      ),
    agreeMuteVote: (roomId: string, voteId: string) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/chat/mute-votes/${encodeURIComponent(voteId)}/agree`,
        { method: "POST" },
        muteOf,
      ),
    declineMuteVote: (roomId: string, voteId: string) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/chat/mute-votes/${encodeURIComponent(voteId)}/decline`,
        { method: "POST" },
        muteOf,
      ),
    /** An Admin ends a member's mute, in every room (SIM-309.2). `ended: false` = there was none. */
    endMute: (memberId: string) =>
      call<{ ended: boolean }>(
        `/api/chat/mutes/${encodeURIComponent(memberId)}`,
        { method: "DELETE" },
        (b) =>
          isObject(b) && typeof b.ended === "boolean"
            ? { ok: true, value: { ended: b.ended } }
            : fail("internal"),
      ),
  };
}

export type ChatApi = ReturnType<typeof createChatApi>;
