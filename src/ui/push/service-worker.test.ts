import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roomIdFromQuery } from "@/lib/push/open-room";
import { shellCopy } from "../copy/shell";

const ORIGIN = "https://simap.example";
const ID = "0b9f2b7e-3c1a-4d55-9a0e-1f2e3d4c5b6a";
const SRC = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");

type Listener = (event: unknown) => void;
type Notif = {
  title: string;
  options: {
    body: string;
    tag: string;
    renotify: boolean;
    icon: string;
    data: { url: string; roomId: string | null };
  };
};
type Fns = {
  notificationFromPayload: (d: unknown, o: string) => Notif;
  targetUrl: (id: unknown, o: string) => string;
  isRoomId: (s: unknown) => boolean;
};

function load(clientsList: unknown[] = []) {
  const listeners: Record<string, Listener> = {};
  const showNotification = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn(() => Promise.resolve());
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (t: string, l: Listener) => (listeners[t] = l),
    registration: { showNotification },
    clients: { matchAll: vi.fn(() => Promise.resolve(clientsList)), openWindow, claim: vi.fn() },
    skipWaiting: vi.fn(),
  };
  const ctx = vm.createContext({
    self,
    MessageChannel,
    Promise,
    setTimeout,
    clearTimeout,
    Array,
    console,
  });
  const fns = vm.runInContext(
    `${SRC}\n;({notificationFromPayload, targetUrl, isRoomId})`,
    ctx,
  ) as Fns;
  return { listeners, self, showNotification, openWindow, ...fns };
}

const payload = (o: Record<string, unknown> = {}) => ({
  v: 1,
  type: "chat_mention",
  org: "o",
  roomId: ID,
  roomName: "Room A",
  messageId: "m",
  sender: "Ann",
  body: "hi @you",
  ...o,
});

describe("sw.js mapping", () => {
  it("maps a valid mention payload", () => {
    const n = load().notificationFromPayload(payload(), ORIGIN);
    expect(n.title).toBe("Room A");
    expect(n.options).toMatchObject({
      body: "Ann: hi @you",
      tag: `room:${ID}`,
      renotify: true,
      icon: "/icons/icon-192.png",
      data: { url: `${ORIGIN}/checkin?roomId=${ID}`, roomId: ID },
    });
  });
  it("keeps Vietnamese diacritics", () => {
    const n = load().notificationFromPayload(
      payload({ roomName: "Phòng họp Đà Nẵng", sender: "Nguyễn Văn Ánh" }),
      ORIGIN,
    );
    expect(n.title).toBe("Phòng họp Đà Nẵng");
    expect(n.options.body).toContain("Nguyễn Văn Ánh");
  });
  it("caps long text", () => {
    const n = load().notificationFromPayload(
      payload({ roomName: "r".repeat(300), body: "b".repeat(500) }),
      ORIGIN,
    );
    expect([...n.title]).toHaveLength(100);
    expect([...n.options.body]).toHaveLength(200);
  });
  it("falls back on malformed payloads", () => {
    const w = load();
    for (const bad of [
      null,
      "text",
      5,
      payload({ v: 2 }),
      payload({ type: "x" }),
      payload({ roomName: 1 }),
      payload({ sender: undefined }),
      payload({ body: null }),
    ]) {
      const n = w.notificationFromPayload(bad, ORIGIN);
      expect(n.title).toBe(shellCopy.brand);
      expect(n.options.data.url).toBe(`${ORIGIN}/checkin`);
    }
  });
  it("never builds a URL from payload text", () => {
    const w = load();
    for (const bad of [
      "../x",
      "https://evil.example",
      "%2F",
      ID.toUpperCase(),
      ID.slice(1),
      `${ID}/x`,
    ]) {
      expect(w.targetUrl(bad, ORIGIN)).toBe(`${ORIGIN}/checkin`);
      expect(w.notificationFromPayload(payload({ roomId: bad }), ORIGIN).options.data.url).toBe(
        `${ORIGIN}/checkin`,
      );
    }
  });
  it("isRoomId agrees with roomIdFromQuery", () => {
    const w = load();
    for (const s of [ID, ID.toUpperCase(), "x", "", `${ID}0`]) {
      expect(w.isRoomId(s)).toBe(roomIdFromQuery([s]) !== null);
    }
  });
  it("does no caching and no network", () => {
    const w = load();
    expect(Object.keys(w.listeners).sort()).toEqual([
      "activate",
      "install",
      "notificationclick",
      "push",
    ]);
    expect(SRC).not.toMatch(/\bcaches\b/);
    expect(SRC).not.toContain("fetch(");
  });
});

describe("sw.js push", () => {
  const push = (w: ReturnType<typeof load>, json: () => unknown) => {
    let p: Promise<unknown> | undefined;
    w.listeners.push({ data: { json }, waitUntil: (x: Promise<unknown>) => (p = x) });
    return p;
  };
  it("shows the notification inside waitUntil", async () => {
    const w = load();
    await push(w, () => payload());
    expect(w.showNotification).toHaveBeenCalledWith(
      "Room A",
      expect.objectContaining({ body: "Ann: hi @you" }),
    );
  });
  it("still shows a generic one when the data is not JSON", async () => {
    const w = load();
    await push(w, () => {
      throw new Error("bad");
    });
    expect(w.showNotification).toHaveBeenCalledWith(shellCopy.brand, expect.anything());
  });
});

describe("sw.js click", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const click = async (w: ReturnType<typeof load>) => {
    const close = vi.fn();
    let p: Promise<unknown> | undefined;
    w.listeners.notificationclick({
      notification: { close, data: { url: `${ORIGIN}/checkin?roomId=${ID}`, roomId: ID } },
      waitUntil: (x: Promise<unknown>) => (p = x),
    });
    return { close, done: p! };
  };

  it("opens a window when there is none", async () => {
    const w = load([]);
    const { close, done } = await click(w);
    await done;
    expect(close).toHaveBeenCalled();
    expect(w.openWindow).toHaveBeenCalledTimes(1);
    expect(w.openWindow).toHaveBeenCalledWith(`${ORIGIN}/checkin?roomId=${ID}`);
  });
  it("focuses a window that acks and does nothing else", async () => {
    const navigate = vi.fn();
    const client = {
      focused: false,
      focus: vi.fn(() => Promise.resolve()),
      navigate,
      postMessage: vi.fn((msg: unknown, ports: MessagePort[]) => {
        expect(msg).toEqual({ type: "simap:open-room", roomId: ID });
        ports[0].postMessage("ok");
      }),
    };
    const w = load([client]);
    const { done } = await click(w);
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(client.focus).toHaveBeenCalled();
    expect(client.postMessage).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(w.openWindow).not.toHaveBeenCalled();
  });
  it("navigates when there is no ack, and opens a window when navigate throws", async () => {
    const mk = (navigate: () => Promise<unknown>) => ({
      focused: true,
      focus: vi.fn(() => Promise.resolve()),
      postMessage: vi.fn(),
      navigate: vi.fn(navigate),
    });
    const a = mk(() => Promise.resolve());
    const wa = load([a]);
    const ca = await click(wa);
    await vi.advanceTimersByTimeAsync(1100);
    await ca.done;
    expect(a.navigate).toHaveBeenCalledWith(`${ORIGIN}/checkin?roomId=${ID}`);
    expect(wa.openWindow).not.toHaveBeenCalled();

    const b = mk(() => Promise.reject(new Error("no")));
    const wb = load([b]);
    const cb = await click(wb);
    await vi.advanceTimersByTimeAsync(1100);
    await cb.done;
    expect(wb.openWindow).toHaveBeenCalledTimes(1);
  });
});
