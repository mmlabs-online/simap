import "server-only";
import { parseOrgMembersPage, type UpstreamMember } from "@/lib/validate/org-members";
import { isCanonicalUuid } from "@/lib/validate/uuid";

export const PAGE_LIMIT = 100;
export const MAX_PAGES = 50;
const PAGE_TIMEOUT_MS = 10_000;
const DEADLINE_MS = 60_000;
const DEFAULT_RETRY_S = 60;

export type ReadFailure = "identity_unavailable" | "identity_org_unavailable" | "rate_limited";
export type ReadResult =
  | { ok: true; members: UpstreamMember[] }
  | { ok: false; kind: ReadFailure; retryAfterS?: number };

export type LogEntry = {
  event: "member_sync_upstream";
  status: number | null;
  upstreamCode: string | null;
  pages: number;
  durationMs: number;
};

export type ReadDeps = {
  issuer: string;
  credential: string;
  orgId: string;
  fetchFn?: typeof fetch;
  log?: (entry: LogEntry) => void;
  now?: () => number;
};

const CODE_RE = /^[a-z_]{1,64}$/;

function retryAfter(h: string | null): number {
  const n = h !== null && /^\d{1,6}$/.test(h) ? Number(h) : DEFAULT_RETRY_S;
  return Math.min(300, Math.max(1, n));
}

/**
 * Full members read for one org, sequential pages of 100, no retry. Any fault returns a plain kind and no
 * members: the caller applies nothing from a partial read. Never logs or returns the request, URL or credential.
 */
export async function readAllOrgMembers(d: ReadDeps): Promise<ReadResult> {
  const fetchFn = d.fetchFn ?? fetch;
  const now = d.now ?? Date.now;
  const started = now();
  let pages = 0;
  let status: number | null = null;
  let upstreamCode: string | null = null;
  const done = (r: ReadResult): ReadResult => {
    d.log?.({
      event: "member_sync_upstream",
      status,
      upstreamCode,
      pages,
      durationMs: now() - started,
    });
    return r;
  };
  const fail = (kind: ReadFailure, retryAfterS?: number): ReadResult =>
    done(retryAfterS === undefined ? { ok: false, kind } : { ok: false, kind, retryAfterS });

  if (!isCanonicalUuid(d.orgId)) return fail("identity_unavailable");
  const base = `${d.issuer}/api/v1/apps/simap/orgs/${d.orgId}/members`;
  const members: UpstreamMember[] = [];
  const seen = new Set<string>();

  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES || now() - started > DEADLINE_MS) return fail("identity_unavailable");
    let res: Response;
    try {
      res = await fetchFn(`${base}?limit=${PAGE_LIMIT}&offset=${page * PAGE_LIMIT}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${d.credential}`, Accept: "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      });
    } catch {
      return fail("identity_unavailable");
    }
    pages++;
    status = res.status;
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
      upstreamCode = typeof code === "string" && CODE_RE.test(code) ? code : null;
      if (res.status === 404 && upstreamCode === "org_access_denied") {
        return fail("identity_org_unavailable");
      }
      if (res.status === 429)
        return fail("rate_limited", retryAfter(res.headers.get("Retry-After")));
      return fail("identity_unavailable");
    }
    const parsed = parseOrgMembersPage(body, PAGE_LIMIT);
    if (!parsed) return fail("identity_unavailable");
    for (const m of parsed.items) {
      if (seen.has(m.sub)) return fail("identity_unavailable");
      seen.add(m.sub);
      members.push(m);
    }
    if (parsed.items.length < PAGE_LIMIT) return done({ ok: true, members });
  }
}
