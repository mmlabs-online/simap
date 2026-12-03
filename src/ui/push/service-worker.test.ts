import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roomIdFromQuery } from "@/lib/push/open-room";
import { PRESENCE_REPLY, PRESENCE_REQUEST } from "@/lib/push/presence";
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
  shouldSuppress: (reply: unknown, roomId: unknown, vis: unknown) => boolean;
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
    `${SRC}\n;({notificationFromPayload, targetUrl, isRoomId, shouldSuppress})`,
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

describe("sw.js shouldSuppress", () => {
  const ok = { type: PRESENCE_REPLY, roomId: ID, chatOpen: true, visible: true };
  it("true only for visible client + visible reply + same room + chatOpen true", () => {
    expect(load().shouldSuppress(ok, ID, "visible")).toBe(true);
  });
  it("false for every other combination", () => {
    const s = load().shouldSuppress;
    const cases: [unknown, unknown, unknown][] = [
      [ok, ID, "hidden"],
      [ok, ID, undefined],
      [{ ...ok, visible: false }, ID, "visible"],
      [{ ...ok, visible: undefined }, ID, "visible"],
      [{ ...ok, roomId: "0b9f2b7e-3c1a-4d55-9a0e-1f2e3d4c5b6b" }, ID, "visible"],
      [{ ...ok, roomId: null }, ID, "visible"],
      [{ ...ok, chatOpen: false }, ID, "visible"],
      [{ ...ok, chatOpen: "true" }, ID, "visible"],
      [{ ...ok, roomId: ID.toUpperCase() }, ID.toUpperCase(), "visible"],
      [{ ...ok, type: "x" }, ID, "visible"],
      [null, ID, "visible"],
      ["str", ID, "visible"],
      [{}, ID, "visible"],
      [ok, null, "visible"],
    ];
    for (const [r, id, v] of cases) expect(s(r, id, v)).toBe(false);
  });
});

describe("sw.js push presence", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const ok = { type: PRESENCE_REPLY, roomId: ID, chatOpen: true, visible: true };
  const client = (reply: unknown | "silent", visibilityState = "visible") => ({
    visibilityState,
    postMessage: vi.fn((msg: unknown, ports: MessagePort[]) => {
      expect(msg).toEqual({ type: PRESENCE_REQUEST });
      if (reply !== "silent") ports[0].postMessage(reply);
    }),
  });
  const run = async (w: ReturnType<typeof load>, json: () => unknown = () => payload()) => {
    let p: Promise<unknown> | undefined;
    w.listeners.push({ data: { json }, waitUntil: (x: Promise<unknown>) => (p = x) });
    await vi.advanceTimersByTimeAsync(10);
    return p!;
  };

  it("a visible client on that room's chat: no notification", async () => {
    const c = client(ok);
    const w = load([c]);
    await await run(w);
    expect(c.postMessage).toHaveBeenCalled();
    expect(w.showNotification).not.toHaveBeenCalled();
  });
  it("hidden client, other room, Online tab, null roomId reply: shown", async () => {
    for (const c of [
      client(ok, "hidden"),
      client({ ...ok, visible: false }),
      client({ ...ok, roomId: "0b9f2b7e-3c1a-4d55-9a0e-1f2e3d4c5b6b" }),
      client({ ...ok, chatOpen: false }),
      client({ ...ok, roomId: null }),
    ]) {
      const w = load([c]);
      await await run(w);
      expect(w.showNotification).toHaveBeenCalledTimes(1);
    }
  });
  it("a silent client: not shown at 250 ms, shown by 350 ms", async () => {
    const w = load([client("silent")]);
    let p: Promise<unknown> | undefined;
    w.listeners.push({
      data: { json: () => payload() },
      waitUntil: (x: Promise<unknown>) => (p = x),
    });
    await vi.advanceTimersByTimeAsync(250);
    expect(w.showNotification).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(w.showNotification).toHaveBeenCalledTimes(1);
  });
  it("two clients, one confirms and one is silent: suppressed within the timeout", async () => {
    const w = load([client("silent"), client(ok)]);
    await await run(w);
    expect(w.showNotification).not.toHaveBeenCalled();
  });
  it("malformed replies show", async () => {
    for (const r of [
      null,
      "x",
      {},
      { ...ok, type: "x" },
      { ...ok, chatOpen: "true" },
      { ...ok, roomId: ID.toUpperCase() },
      { type: PRESENCE_REPLY, roomId: ID, chatOpen: true },
    ]) {
      const w = load([client(r)]);
      await await run(w);
      expect(w.showNotification).toHaveBeenCalledTimes(1);
    }
  });
  it("postMessage throws, matchAll rejects, no clients: shown", async () => {
    const bad = {
      visibilityState: "visible",
      postMessage: () => {
        throw new Error("x");
      },
    };
    const a = load([bad]);
    await await run(a);
    expect(a.showNotification).toHaveBeenCalledTimes(1);

    const b = load([]);
    b.self.clients.matchAll.mockImplementation(() => Promise.reject(new Error("x")));
    await await run(b);
    expect(b.showNotification).toHaveBeenCalledTimes(1);

    const c = load([]);
    let p: Promise<unknown> | undefined;
    c.listeners.push({
      data: { json: () => payload() },
      waitUntil: (x: Promise<unknown>) => (p = x),
    });
    await p;
    expect(c.showNotification).toHaveBeenCalledTimes(1);
  });
  it("bad JSON is shown as the generic notification even with a confirming client", async () => {
    const c = client(ok);
    const w = load([c]);
    await await run(w, () => {
      throw new Error("bad");
    });
    expect(c.postMessage).not.toHaveBeenCalled();
    expect(w.showNotification).toHaveBeenCalledWith(shellCopy.brand, expect.anything());
  });
  it("presence message strings match src/lib/push/presence.ts", () => {
    expect(SRC).toContain(JSON.stringify(PRESENCE_REQUEST));
    expect(SRC).toContain(JSON.stringify(PRESENCE_REPLY));
  });
});
