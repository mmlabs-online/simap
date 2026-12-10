import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { AdminAnnouncement, AnnouncementHistoryPage } from "@/lib/announcements/types";
import type { AnnouncementPublishInput } from "@/lib/validate/announcement";

export type AnnouncementsResult<T> =
  | { ok: true; value: T; status: number }
  /** `status` is null when no HTTP answer came (network, access error). */
  | { ok: false; code: string; status: number | null };

const fail = (code: string, status: number | null = null): AnnouncementsResult<never> => ({
  ok: false,
  code,
  status,
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const readPage = (b: unknown): AnnouncementHistoryPage | undefined =>
  isRecord(b) &&
  Array.isArray(b.items) &&
  (b.nextCursor === null || typeof b.nextCursor === "string")
    ? { items: b.items as AdminAnnouncement[], nextCursor: b.nextCursor }
    : undefined;

const readOne = (b: unknown): AdminAnnouncement | undefined =>
  isRecord(b) && isRecord(b.announcement) && typeof b.announcement.id === "string"
    ? (b.announcement as AdminAnnouncement)
    : undefined;

async function errorCode(res: Response): Promise<string> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    return isRecord(e) && typeof e.code === "string" ? e.code : "internal";
  } catch {
    return "internal";
  }
}

/** Announcement admin calls (NTF-02). Every method resolves and never throws. */
export function createAnnouncementsApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    read: (body: unknown) => T | undefined,
    init?: RequestInit,
  ): Promise<AnnouncementsResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res), res.status);
    let value: T | undefined;
    try {
      value = read(await res.json());
    } catch {
      value = undefined;
    }
    return value === undefined
      ? fail("internal", res.status)
      : { ok: true, value, status: res.status };
  }

  return {
    history: (cursor?: string) =>
      call(
        `/api/announcements${cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`}`,
        readPage,
      ),
    publish: (input: AnnouncementPublishInput) =>
      call("/api/announcements", readOne, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: input.requestId,
          title: input.title,
          versionLabel: input.versionLabel,
          body: input.body,
        }),
      }),
    withdraw: (id: string) =>
      call(`/api/announcements/${encodeURIComponent(id)}/withdraw`, readOne, { method: "POST" }),
  };
}

export type AnnouncementsApi = ReturnType<typeof createAnnouncementsApi>;
