/** Opt-in state for browser push (pure). The browser is read in `src/ui/push`; this module only decides. */

export type PushPermission = "default" | "granted" | "denied";

export type PushEnv = {
  /** serviceWorker, PushManager and Notification all exist. */
  supported: boolean;
  /** iOS or iPadOS in a Safari tab (push needs the Home Screen app). */
  iosTab: boolean;
  permission: PushPermission;
};

export type PushKeyState =
  | { state: "loading" }
  | { state: "disabled" }
  | { state: "error" }
  | { state: "ready"; publicKey: string };

export type PushStatus =
  | "checking"
  | "ios_home_screen"
  | "unsupported"
  | "server_off"
  | "key_error"
  | "denied"
  | "off"
  | "on";

/** `env` null until the browser was read; `subscribed` null until the subscription was read. */
export function pushStatus(i: {
  env: PushEnv | null;
  key: PushKeyState;
  subscribed: boolean | null;
}): PushStatus {
  if (i.env === null) return "checking";
  if (i.env.iosTab) return "ios_home_screen";
  if (!i.env.supported) return "unsupported";
  if (i.key.state === "disabled") return "server_off";
  if (i.key.state === "error") return "key_error";
  if (i.key.state === "loading" || i.subscribed === null) return "checking";
  if (i.env.permission === "denied") return "denied";
  return i.env.permission === "granted" && i.subscribed ? "on" : "off";
}

/** True in an iPhone or iPad browser tab; false in the Home Screen app and elsewhere. */
export function iosNeedsHomeScreen(i: {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
}): boolean {
  if (i.standalone) return false;
  if (/iPhone|iPad|iPod/.test(i.userAgent)) return true;
  // iPadOS 13+ reports a Mac.
  return i.platform === "MacIntel" && i.maxTouchPoints > 1;
}

/** The VAPID public key (base64url, no padding) as the bytes `pushManager.subscribe` wants. */
export function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
