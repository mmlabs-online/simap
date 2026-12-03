import type { ApiFetch } from "@/lib/api/fetch";
import {
  base64UrlToUint8Array,
  iosNeedsHomeScreen,
  type PushEnv,
  type PushPermission,
} from "@/lib/push/opt-in";

const USER_AGENT_MAX = 256;
const KEY_PATH = "/api/me/push/key";
const SUBSCRIPTION_PATH = "/api/me/push/subscription";

export type PushResult = { ok: true } | { ok: false; code: string };
export type PushKeyResult = { enabled: false } | { enabled: true; publicKey: string };

/** The browser pieces the glue needs, injected so the order of calls is testable. */
export type PushDeps = {
  apiFetch: ApiFetch;
  sw: Pick<ServiceWorkerContainer, "register" | "ready" | "getRegistration">;
  requestPermission: () => Promise<NotificationPermission>;
  permission: () => PushPermission;
  userAgent: string;
};

const fail = (code: string): PushResult => ({ ok: false, code });

async function codeOf(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    if (typeof code === "string") return code;
  } catch {
    // unreadable body
  }
  return "internal";
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Reads what this browser can do. Call from an effect only (touches `window`). */
export function readPushEnv(): PushEnv {
  const supported =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const iosTab = iosNeedsHomeScreen({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone:
      (navigator as unknown as { standalone?: boolean }).standalone === true ||
      window.matchMedia("(display-mode: standalone)").matches,
  });
  return { supported, iosTab, permission: supported ? Notification.permission : "default" };
}

/** The server's VAPID public key (`enabled: false` when push is off on this server). */
export async function fetchPushKey(apiFetch: ApiFetch): Promise<PushKeyResult> {
  const res = await apiFetch(KEY_PATH);
  if (!res.ok) throw new Error("push key");
  const body = (await res.json()) as { enabled?: unknown; publicKey?: unknown };
  if (body.enabled === true && typeof body.publicKey === "string") {
    return { enabled: true, publicKey: body.publicKey };
  }
  return { enabled: false };
}

/** The subscription of this browser, or null (also when the browser has no worker). */
export async function currentSubscription(
  sw: Pick<ServiceWorkerContainer, "getRegistration">,
): Promise<PushSubscription | null> {
  const reg = await sw.getRegistration("/sw.js");
  return reg ? reg.pushManager.getSubscription() : null;
}

async function putSubscription(deps: PushDeps, sub: PushSubscription): Promise<PushResult> {
  const json = sub.toJSON();
  const res = await deps.apiFetch(
    SUBSCRIPTION_PATH,
    jsonInit("PUT", {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
      userAgent: deps.userAgent.slice(0, USER_AGENT_MAX),
    }),
  );
  return res.ok ? { ok: true } : fail(await codeOf(res));
}

/**
 * Turns push on. `requestPermission` is the first await (Safari needs it inside the click). A refused permission
 * makes no subscription and no request.
 */
export async function enablePush(deps: PushDeps, publicKey: string): Promise<PushResult> {
  try {
    const permission = await deps.requestPermission();
    if (permission !== "granted") return fail("permission_denied");
    await deps.sw.register("/sw.js", { scope: "/", updateViaCache: "none" });
    const reg = await deps.sw.ready;
    const options = {
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8Array(publicKey),
    };
    let sub: PushSubscription;
    try {
      sub = await reg.pushManager.subscribe(options);
    } catch (e) {
      if (!(e instanceof DOMException) || e.name !== "InvalidStateError") throw e;
      // A subscription made with another key: drop it and try once more.
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      sub = await reg.pushManager.subscribe(options);
    }
    const put = await putSubscription(deps, sub);
    if (!put.ok) await sub.unsubscribe().catch(() => false);
    return put;
  } catch {
    return fail("push_failed");
  }
}

/** Turns push off: the server row first; only when that worked is the local subscription dropped. */
export async function disablePush(deps: PushDeps): Promise<PushResult> {
  try {
    const sub = await currentSubscription(deps.sw);
    if (!sub) return { ok: true };
    const res = await deps.apiFetch(
      SUBSCRIPTION_PATH,
      jsonInit("DELETE", { endpoint: sub.endpoint }),
    );
    if (!res.ok) return fail(await codeOf(res));
    await sub.unsubscribe();
    return { ok: true };
  } catch {
    return fail("push_failed");
  }
}

/** Sends the subscription again when permission is granted and one exists (heals a server row that expired). */
export async function resyncPush(deps: PushDeps): Promise<boolean> {
  try {
    if (deps.permission() !== "granted") return false;
    const sub = await currentSubscription(deps.sw);
    if (!sub) return false;
    return (await putSubscription(deps, sub)).ok;
  } catch {
    return false;
  }
}
