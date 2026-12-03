import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import type { PushConfig } from "./config";
import { sendMentionPushes, type SendMentionInput } from "./send";

const scope = { orgId: "org-1" } as never as OrgScope;
const SECRET_BODY = "SECRET-BODY-TEXT";
const ROOM = "SECRET-ROOM-NAME";
const on: PushConfig = {
  mode: "on",
  publicKey: "VAPID-PUB-VALUE",
  privateKey: "VAPID-PRIV-VALUE",
  subject: "mailto:v@example.com",
};
const base: SendMentionInput = {
  scope,
  messageId: "7",
  roomId: "room-1",
  authorMemberId: "a",
  senderName: "Author",
  body: SECRET_BODY,
  mentionedMemberIds: ["b", "c"],
};
const row = (i: number) => ({
  id: `id-${i}`,
  endpoint: `https://fcm.googleapis.com/ENDPOINT-${i}`,
  p256dh: `P256DH-${i}`,
  auth: `AUTH-${i}`,
});

/** A fake db answering the room lookup, the subscription query and the cleanup statements. */
function fakeDb(rows: unknown[], room: unknown[] = [{ name: ROOM }]) {
  const calls: { text: string; values: unknown[] }[] = [];
  return {
    calls,
    query: vi.fn(async (text: string, values: unknown[]) => {
      calls.push({ text, values });
      if (text.includes("from chat_message")) return { rows: room };
      if (text.includes("from push_subscriptions")) return { rows };
      return { rows: [] };
    }),
  };
}

afterEach(() => vi.useRealTimers());

describe("sendMentionPushes", () => {
  it("config off: no query, no send", async () => {
    const db = fakeDb([row(1)]);
    const send = vi.fn();
    await sendMentionPushes(base, { db, config: () => ({ mode: "off" }), send });
    expect(db.query).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("no recipients: no query", async () => {
    const db = fakeDb([row(1)]);
    await sendMentionPushes(
      { ...base, mentionedMemberIds: ["a", "a"] },
      { db, config: () => on, send: vi.fn() },
    );
    expect(db.query).not.toHaveBeenCalled();
  });

  it("message deleted or room disabled: no send", async () => {
    const db = fakeDb([row(1)], []);
    const send = vi.fn();
    await sendMentionPushes(base, { db, config: () => on, send });
    expect(send).not.toHaveBeenCalled();
  });

  it("one send per subscription with the same payload and the configured vapid details", async () => {
    const db = fakeDb([row(1), row(2), row(3)]);
    const send = vi.fn(async () => ({}));
    await sendMentionPushes(base, { db, config: () => on, send, log: () => {} });
    expect(send).toHaveBeenCalledTimes(3);
    const payloads = new Set(send.mock.calls.map((c) => (c as unknown[])[1]));
    expect(payloads.size).toBe(1);
    expect(JSON.parse([...payloads][0] as string)).toMatchObject({
      type: "chat_mention",
      org: "org-1",
      roomName: ROOM,
      body: SECRET_BODY,
    });
    expect((send.mock.calls[0] as unknown[])[2]).toEqual({
      subject: on.subject,
      publicKey: on.publicKey,
      privateKey: on.privateKey,
    });
  });

  it("404/410 delete the row; 500, 413, 401 and non-HTTP errors keep it", async () => {
    const db = fakeDb([row(1), row(2), row(3), row(4), row(5), row(6)]);
    const codes: Record<string, unknown> = {
      "id-1": 410,
      "id-2": 404,
      "id-3": 500,
      "id-4": 413,
      "id-5": 401,
    };
    const send = vi.fn(async (t: { endpoint: string }) => {
      const id = `id-${t.endpoint.split("-").pop()}`;
      throw Object.assign(new Error(t.endpoint), { statusCode: codes[id] });
    });
    await sendMentionPushes(base, { db, config: () => on, send, log: () => {} });
    const del = db.calls.find((c) => c.text.startsWith("delete from push_subscriptions"));
    expect((del?.values[1] as string[]).sort()).toEqual(["id-1", "id-2"]);
    expect(db.calls.some((c) => c.text.includes("last_success_at"))).toBe(false);
  });

  it("a send that never resolves: resolves by the deadline; concurrency never exceeds 5", async () => {
    vi.useFakeTimers();
    const db = fakeDb(Array.from({ length: 12 }, (_, i) => row(i)));
    let active = 0;
    let peak = 0;
    const send = vi.fn(() => {
      active++;
      peak = Math.max(peak, active);
      return new Promise(() => {});
    });
    const logs: Record<string, unknown>[] = [];
    const p = sendMentionPushes(base, {
      db,
      config: () => on,
      send,
      log: (e) => logs.push(e),
      deadlineMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1001);
    await p;
    expect(peak).toBe(5);
    expect(logs[0]).toMatchObject({ event: "push_sent", sent: 0, timedOut: 12 });
  });

  it("no send starts after the deadline", async () => {
    vi.useFakeTimers();
    const db = fakeDb(Array.from({ length: 12 }, (_, i) => row(i)));
    const resolvers: (() => void)[] = [];
    const send = vi.fn(() => new Promise<void>((r) => resolvers.push(r)));
    const p = sendMentionPushes(base, {
      db,
      config: () => on,
      send,
      log: () => {},
      deadlineMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1001);
    await p;
    expect(send).toHaveBeenCalledTimes(5);
    resolvers.forEach((r) => r());
    await vi.advanceTimersByTimeAsync(10);
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("a db error is caught and logged once; never rejects", async () => {
    const logs: Record<string, unknown>[] = [];
    const db = { query: vi.fn(async () => Promise.reject(new Error("boom ENDPOINT"))) };
    await expect(
      sendMentionPushes(base, { db, config: () => on, send: vi.fn(), log: (e) => logs.push(e) }),
    ).resolves.toBeUndefined();
    expect(logs).toEqual([{ event: "push_error" }]);
    await expect(
      sendMentionPushes(base, {
        db,
        config: () => {
          throw new Error("cfg");
        },
        log: () => {
          throw new Error("log");
        },
      }),
    ).resolves.toBeUndefined();
  });

  it("logs carry no endpoint, keys, body, room name or VAPID value", async () => {
    const db = fakeDb([row(1), row(2)]);
    const logs: Record<string, unknown>[] = [];
    const send = vi.fn(async (t: { endpoint: string }) => {
      if (t.endpoint.endsWith("-1")) {
        throw Object.assign(new Error(`${t.endpoint} ${SECRET_BODY}`), { statusCode: 500 });
      }
    });
    await sendMentionPushes(base, { db, config: () => on, send, log: (e) => logs.push(e) });
    const text = JSON.stringify(logs);
    expect(logs).toHaveLength(1);
    for (const s of ["ENDPOINT", "P256DH", "AUTH-", SECRET_BODY, ROOM, "VAPID-"]) {
      expect(text).not.toContain(s);
    }
  });
});
