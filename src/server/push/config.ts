import "server-only";

export class PushConfigError extends Error {}

export type PushConfig =
  | { mode: "off" }
  | { mode: "on"; publicKey: string; privateKey: string; subject: string };

const NAMES = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] as const;

/** An uncompressed P-256 public key (65 bytes) and a private key (32 bytes), base64url without padding. */
const PUBLIC_RE = /^[A-Za-z0-9_-]{87}$/;
const PRIVATE_RE = /^[A-Za-z0-9_-]{43}$/;
const SUBJECT_RE = /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/;

/**
 * An empty string counts as unset. All three unset: off. All three set and valid: on. Anything else throws, naming
 * variables only, never values.
 */
export function loadPushConfig(env: Record<string, string | undefined>): PushConfig {
  const vals = NAMES.map((n) => env[n] || "");
  const missing = NAMES.filter((_, i) => !vals[i]);
  if (missing.length === NAMES.length) return { mode: "off" };
  if (missing.length > 0) {
    throw new PushConfigError(`Web Push config is incomplete, missing: ${missing.join(", ")}`);
  }
  const [publicKey, privateKey, subject] = vals;
  const bad: string[] = [];
  if (!PUBLIC_RE.test(publicKey)) bad.push(NAMES[0]);
  if (!PRIVATE_RE.test(privateKey)) bad.push(NAMES[1]);
  if (!SUBJECT_RE.test(subject)) bad.push(NAMES[2]);
  if (bad.length > 0) throw new PushConfigError(`malformed Web Push config: ${bad.join(", ")}`);
  return { mode: "on", publicKey, privateKey, subject };
}

declare global {
  var __simapPushConfigLogged: boolean | undefined;
}

/**
 * Lazy: reads env at call time, never at import (so `next build` needs no env). A bad config is logged once per
 * process (code only) and treated as off, so it can never break a request.
 */
export function getPushConfig(): PushConfig {
  try {
    return loadPushConfig(process.env);
  } catch (err) {
    if (!(err instanceof PushConfigError)) throw err;
    if (!globalThis.__simapPushConfigLogged) {
      globalThis.__simapPushConfigLogged = true;
      console.error(JSON.stringify({ event: "push_config", code: "invalid" }));
    }
    return { mode: "off" };
  }
}
