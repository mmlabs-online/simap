import { isCanonicalUuid } from "@/lib/validate/uuid";
import type { EndpointLike } from "../auth/authChannel";

export const ANNOUNCEMENT_CHANNEL_NAME = "simap.announcements";

/** Tab-to-tab messages (NTF-02). They carry no content: `closed` names an id, `changed` only asks for a re-read. */
export type AnnouncementMessage =
  | { v: 1; type: "closed"; accountId: string; orgId: string; id: string; at: number }
  | { v: 1; type: "changed"; accountId: string; orgId: string; at: number };

export interface AnnouncementChannel {
  post: (m: AnnouncementMessage) => void;
  subscribe: (fn: (m: AnnouncementMessage) => void) => () => void;
  close: () => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_AGE_MS = 10_000;
const MAX_FUTURE_MS = 5_000;

/** Validates a received message; returns a fresh object with only the known fields, else null. */
export function parseAnnouncementMessage(raw: unknown, now: number): AnnouncementMessage | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  if (m.v !== 1) return null;
  if (typeof m.accountId !== "string") return null;
  if (m.accountId !== "dev" && !UUID_RE.test(m.accountId)) return null;
  if (typeof m.orgId !== "string" || !UUID_RE.test(m.orgId)) return null;
  if (typeof m.at !== "number" || !Number.isFinite(m.at)) return null;
  if (m.at < now - MAX_AGE_MS || m.at > now + MAX_FUTURE_MS) return null;
  const orgId = m.orgId.toLowerCase();
  if (m.type === "changed")
    return { v: 1, type: "changed", accountId: m.accountId, orgId, at: m.at };
  if (m.type !== "closed" || !isCanonicalUuid(m.id)) return null;
  return { v: 1, type: "closed", accountId: m.accountId, orgId, id: m.id, at: m.at };
}

const defaultCreate = (name: string): EndpointLike | undefined =>
  typeof BroadcastChannel === "function"
    ? (new BroadcastChannel(name) as unknown as EndpointLike)
    : undefined;

/** Every failure (missing API, throwing constructor or postMessage) degrades to a no-op: each tab then works alone. */
export function createAnnouncementChannel({
  create = defaultCreate,
  name = ANNOUNCEMENT_CHANNEL_NAME,
  now = () => Date.now(),
}: {
  create?: (name: string) => EndpointLike | undefined;
  name?: string;
  now?: () => number;
} = {}): AnnouncementChannel {
  let endpoint: EndpointLike | undefined;
  try {
    endpoint = create(name);
  } catch {
    endpoint = undefined;
  }
  return {
    post(m) {
      try {
        endpoint?.postMessage(m);
      } catch {
        // ignored
      }
    },
    subscribe(fn) {
      if (!endpoint) return () => {};
      const ep = endpoint;
      const handler = (ev: { data: unknown }) => {
        const msg = parseAnnouncementMessage(ev.data, now());
        if (msg) fn(msg);
      };
      ep.addEventListener("message", handler);
      return () => ep.removeEventListener("message", handler);
    },
    close() {
      try {
        endpoint?.close();
      } catch {
        // ignored
      }
      endpoint = undefined;
    },
  };
}
