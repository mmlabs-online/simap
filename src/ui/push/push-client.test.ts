import { describe, expect, it, vi } from "vitest";
import { disablePush, enablePush, resyncPush, type PushDeps } from "./push-client";

const KEY = "SGVsbG8";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function setup(
  over: {
    permission?: NotificationPermission;
    subscribe?: () => Promise<unknown>;
    fetchStatus?: number;
    existing?: unknown;
  } = {},
) {
  const log: string[] = [];
  const sub = {
    endpoint: "https://fcm.googleapis.com/x",
    toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(() => (log.push("unsubscribe"), Promise.resolve(true))),
  };
  const pushManager = {
    subscribe: vi.fn(over.subscribe ?? (() => (log.push("subscribe"), Promise.resolve(sub)))),
    getSubscription: vi.fn(() =>
      Promise.resolve(over.existing === undefined ? sub : over.existing),
    ),
  };
  const reg = { pushManager };
  const apiFetch = vi.fn((path: string, init?: RequestInit) => {
    log.push(`${init?.method ?? "GET"} ${path}`);
    const s = over.fetchStatus ?? 200;
    return Promise.resolve(
      s === 200 ? json(200, { ok: true }) : json(s, { error: { code: "push_disabled" } }),
    );
  });
  const deps = {
    apiFetch,
    sw: {
      register: vi.fn(() => (log.push("register"), Promise.resolve(reg))),
      ready: Promise.resolve(reg),
      getRegistration: vi.fn(() => Promise.resolve(reg)),
    },
    requestPermission: vi.fn(
      () => (log.push("permission"), Promise.resolve(over.permission ?? "granted")),
    ),
    permission: () => over.permission ?? "granted",
    userAgent: "u".repeat(400),
  } as unknown as PushDeps;
  return { deps, log, sub, pushManager, apiFetch };
}

describe("enablePush", () => {
  it("asks permission before any other call", async () => {
    const { deps, log } = setup();
    expect(await enablePush(deps, KEY)).toEqual({ ok: true });
    expect(log).toEqual(["permission", "register", "subscribe", "PUT /api/me/push/subscription"]);
  });
  it("denied or dismissed makes no subscription and no request", async () => {
    for (const permission of ["denied", "default"] as const) {
      const { deps, log } = setup({ permission });
      expect(await enablePush(deps, KEY)).toEqual({ ok: false, code: "permission_denied" });
      expect(log).toEqual(["permission"]);
    }
  });
  it("PUTs endpoint, keys and a capped user agent; registers with scope and no cache", async () => {
    const { deps, apiFetch } = setup();
    await enablePush(deps, KEY);
    expect(deps.sw.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
    const body = JSON.parse(String(apiFetch.mock.calls[0][1]?.body));
    expect(body).toEqual({
      endpoint: "https://fcm.googleapis.com/x",
      keys: { p256dh: "p", auth: "a" },
      userAgent: "u".repeat(256),
    });
  });
  it("retries once after InvalidStateError by dropping the old subscription", async () => {
    let n = 0;
    const { deps, sub, pushManager } = setup({
      subscribe: () =>
        ++n === 1
          ? Promise.reject(new DOMException("x", "InvalidStateError"))
          : Promise.resolve({ ...sub }),
    });
    expect((await enablePush(deps, KEY)).ok).toBe(true);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
  });
  it("a second InvalidStateError is an error", async () => {
    const { deps } = setup({
      subscribe: () => Promise.reject(new DOMException("x", "InvalidStateError")),
    });
    expect(await enablePush(deps, KEY)).toEqual({ ok: false, code: "push_failed" });
  });
  it("a failed PUT drops the local subscription and returns the API code", async () => {
    const { deps, sub } = setup({ fetchStatus: 409 });
    expect(await enablePush(deps, KEY)).toEqual({ ok: false, code: "push_disabled" });
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
  it("a network error is an error, not a throw", async () => {
    const { deps, apiFetch } = setup();
    apiFetch.mockRejectedValueOnce(new Error("net"));
    expect(await enablePush(deps, KEY)).toEqual({ ok: false, code: "push_failed" });
  });
});

describe("disablePush", () => {
  it("DELETEs first and only then unsubscribes", async () => {
    const { deps, log } = setup();
    expect(await disablePush(deps)).toEqual({ ok: true });
    expect(log).toEqual(["DELETE /api/me/push/subscription", "unsubscribe"]);
  });
  it("keeps the local subscription when the DELETE fails", async () => {
    const { deps, sub } = setup({ fetchStatus: 500 });
    expect((await disablePush(deps)).ok).toBe(false);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });
  it("with no subscription it is ok and sends nothing", async () => {
    const { deps, apiFetch } = setup({ existing: null });
    expect(await disablePush(deps)).toEqual({ ok: true });
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("resyncPush", () => {
  it("PUTs only when granted and subscribed", async () => {
    const a = setup();
    expect(await resyncPush(a.deps)).toBe(true);
    expect(a.apiFetch).toHaveBeenCalledTimes(1);
    const b = setup({ permission: "default" });
    expect(await resyncPush(b.deps)).toBe(false);
    expect(b.apiFetch).not.toHaveBeenCalled();
    const c = setup({ existing: null });
    expect(await resyncPush(c.deps)).toBe(false);
    expect(c.apiFetch).not.toHaveBeenCalled();
  });
});
