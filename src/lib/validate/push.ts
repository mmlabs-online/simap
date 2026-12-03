import { parse as parseLegacy } from "node:url";
import type { Validated } from "./room";

export type PushSubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
};

const EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
]);
const WNS_SUFFIX = ".notify.windows.com";

const P256DH_RE = /^[A-Za-z0-9_-]{87}$/;
const AUTH_RE = /^[A-Za-z0-9_-]{22}$/;
const MAX_ENDPOINT = 2048;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** `field` is "body" for a wrong shape (400), "endpoint"/"keys" for a bad value (422), "host" for a refused push service (422). */
type Bad = { ok: false; field: "body" | "endpoint" | "keys" | "host" };

const HOST_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/;
const AUTHORITY_RE = /^([A-Za-z0-9.-]+)(?::443)?$/;

/**
 * SSRF guard: the server POSTs to this URL. web-push parses it with the legacy `url.parse()`, which ends the hostname at
 * characters (`;`, `*`, ...) that WHATWG `URL` keeps, so the raw authority must equal the WHATWG hostname and both
 * parsers must agree. Returns the normalized href, which is what gets stored.
 */
function checkEndpoint(raw: string): { ok: true; href: string } | Bad {
  const bad: Bad = { ok: false, field: "endpoint" };
  if (raw.length === 0 || raw.length > MAX_ENDPOINT) return bad;
  if (!raw.startsWith("https://") || raw !== raw.trim() || raw.includes("\\")) return bad;
  const authority = raw.slice(8).split(/[/?#]/, 1)[0];
  const m = AUTHORITY_RE.exec(authority);
  if (!m) return bad;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return bad;
  }
  if (u.protocol !== "https:" || u.username || u.password) return bad;
  if (u.port !== "") return bad;
  if (m[1].toLowerCase() !== u.hostname || !HOST_RE.test(u.hostname)) return bad;
  let legacyHost: string | null;
  try {
    // eslint-disable-next-line n/no-deprecated-api
    legacyHost = parseLegacy(raw).hostname;
  } catch {
    return bad;
  }
  if (legacyHost !== u.hostname) return bad;
  const host = u.hostname;
  const allowed =
    EXACT_HOSTS.has(host) || (host.endsWith(WNS_SUFFIX) && host.length > WNS_SUFFIX.length);
  return allowed ? { ok: true, href: u.href } : { ok: false, field: "host" };
}

function cleanUserAgent(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .trim();
  const cut = [...t].slice(0, 120).join("").trim();
  return cut === "" ? null : cut;
}

/** The body of PUT /api/me/push/subscription. Extra fields (e.g. `expirationTime`) are ignored. */
export function validatePushSubscription(body: unknown): Validated<PushSubscriptionInput> | Bad {
  if (!isObject(body) || typeof body.endpoint !== "string" || !isObject(body.keys)) {
    return { ok: false, field: "body" };
  }
  const { p256dh, auth } = body.keys;
  if (typeof p256dh !== "string" || typeof auth !== "string") return { ok: false, field: "body" };
  const e = checkEndpoint(body.endpoint);
  if (!e.ok) return e;
  const p = p256dh.replace(/=+$/, "");
  const a = auth.replace(/=+$/, "");
  if (!P256DH_RE.test(p) || !AUTH_RE.test(a)) return { ok: false, field: "keys" };
  return {
    ok: true,
    value: {
      endpoint: e.href,
      p256dh: p,
      auth: a,
      userAgent: cleanUserAgent(body.userAgent),
    },
  };
}

/** The body of DELETE /api/me/push/subscription: only the endpoint, no allow-list check. */
export function validatePushUnsubscribe(body: unknown): Validated<string> {
  if (!isObject(body) || typeof body.endpoint !== "string") return { ok: false, field: "body" };
  if (body.endpoint.length < 1 || body.endpoint.length > MAX_ENDPOINT) {
    return { ok: false, field: "body" };
  }
  return { ok: true, value: body.endpoint };
}
