import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createNotificationsApi } from "./notifications-api";

const dto = (id: string, kind = "seat_assigned") => ({
  id,
  kind,
  entity: { type: "seat", id: "s" },
  payload: { seat: "A", room: "R" },
  readAt: null,
  createdAt: "2026-12-03T10:00:00.000000Z",
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fake(res: () => Response | Promise<Response>) {
  const calls: { path: string; init?: RequestInit }[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return res();
  }) as ApiFetch;
  return { api: createNotificationsApi(fetcher), calls };
}

describe("notifications api", () => {
  it("unreadCount reads {unread, chatMention}; a missing chatMention is 0; a non-number unread is internal", async () => {
    expect(await fake(() => json({ unread: 3, chatMention: 2 })).api.unreadCount()).toEqual({
      ok: true,
      value: { unread: 3, chatMention: 2 },
    });
    expect(await fake(() => json({ unread: 3 })).api.unreadCount()).toEqual({
      ok: true,
      value: { unread: 3, chatMention: 0 },
    });
    expect(await fake(() => json({ unread: "3" })).api.unreadCount()).toEqual({
      ok: false,
      code: "internal",
    });
  });

  it("unreadSummary adds excludeRoom only when given, reads both numbers, rejects a malformed body, maps errors", async () => {
    const { api, calls } = fake(() => json({ mentions: 2, notifications: 3 }));
    expect(await api.unreadSummary(null)).toEqual({
      ok: true,
      value: { mentions: 2, notifications: 3 },
    });
    await api.unreadSummary("r 1");
    expect(calls.map((c) => c.path)).toEqual([
      "/api/me/unread-summary",
      "/api/me/unread-summary?excludeRoom=r%201",
    ]);
    expect(await fake(() => json({ mentions: 2 })).api.unreadSummary(null)).toEqual({
      ok: false,
      code: "internal",
    });
    expect(
      await fake(() => json({ mentions: "2", notifications: 1 })).api.unreadSummary(null),
    ).toEqual({ ok: false, code: "internal" });
    const denied = fake(() => {
      throw new ApiAccessError("signed_out");
    });
    expect(await denied.api.unreadSummary(null)).toEqual({ ok: false, code: "unauthenticated" });
    expect(await fake(() => Promise.reject(new Error("x"))).api.unreadSummary(null)).toEqual({
      ok: false,
      code: "unavailable",
    });
  });

  it("list sends before= encoded and reads items/nextCursor; drops malformed items, keeps unknown kinds", async () => {
    const { api, calls } = fake(() =>
      json({ items: [dto("a"), { id: 1 }, dto("b", "from_the_future")], nextCursor: "c_1" }),
    );
    const r = await api.list("2026-12-03T10:00:00.000000Z_x y");
    expect(calls[0].path).toBe(
      "/api/me/notifications?before=2026-12-03T10%3A00%3A00.000000Z_x%20y",
    );
    expect(r.ok && r.value.items.map((n) => n.id)).toEqual(["a", "b"]);
    expect(r.ok && r.value.nextCursor).toBe("c_1");
    await api.list();
    expect(calls[1].path).toBe("/api/me/notifications");
  });

  it("markRead POSTs the encoded id; 404 gives not_found", async () => {
    const ok = fake(() => json({ notification: dto("a/b") }));
    const r = await ok.api.markRead("a/b");
    expect(ok.calls[0]).toMatchObject({ path: "/api/me/notifications/a%2Fb/read" });
    expect(ok.calls[0].init?.method).toBe("POST");
    expect(r.ok).toBe(true);
    const nf = fake(() => json({ error: { code: "not_found" } }, 404));
    expect(await nf.api.markRead("x")).toEqual({ ok: false, code: "not_found" });
  });

  it("markAll POSTs read-all and reads {updated}", async () => {
    const { api, calls } = fake(() => json({ updated: 4 }));
    expect(await api.markAll()).toEqual({ ok: true, value: 4 });
    expect(calls[0].path).toBe("/api/me/notifications/read-all");
    expect(calls[0].init?.method).toBe("POST");
  });

  it("an ApiAccessError maps to its code, a network error to unavailable; never throws", async () => {
    const denied = fake(() => {
      throw new ApiAccessError("forbidden");
    });
    expect(await denied.api.unreadCount()).toEqual({ ok: false, code: "forbidden" });
    const out = fake(() => {
      throw new ApiAccessError("signed_out");
    });
    expect(await out.api.markAll()).toEqual({ ok: false, code: "unauthenticated" });
    const down = fake(() => Promise.reject(new TypeError("network")));
    expect(await down.api.list()).toEqual({ ok: false, code: "unavailable" });
  });
});
