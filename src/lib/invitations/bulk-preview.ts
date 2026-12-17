import type { ParsedRow } from "./parse-addresses";

export type PreviewStatus = "will" | "invalid" | "duplicate" | "member" | "invited";
export type PreviewRow = { raw: string; email: string | null; status: PreviewStatus };
export type Known = { members: ReadonlySet<string>; invited: ReadonlySet<string> };

/** Precedence: invalid > duplicate > already a member > already invited > will invite. */
export function classify(rows: readonly ParsedRow[], known: Known): PreviewRow[] {
  return rows.map((r) => {
    const { raw, email } = r;
    if (r.status === "invalid" || email === null) return { raw, email: null, status: "invalid" };
    if (r.status === "duplicate") return { raw, email, status: "duplicate" };
    if (known.members.has(email)) return { raw, email, status: "member" };
    if (known.invited.has(email)) return { raw, email, status: "invited" };
    return { raw, email, status: "will" };
  });
}

type Res<T> = { ok: true; value: T } | { ok: false; code: string };
export type MemberPage = { items: { email: string | null }[]; nextCursor: string | null };

export const KNOWN_MAX_PAGES = 100;

/**
 * Collects every member email (active or deactivated) and every pending-invitation email. Fails closed: any
 * page error, a pending-list error or more than `KNOWN_MAX_PAGES` pages returns an error and no sets.
 */
export async function collectKnown(
  loadPage: (cursor?: string) => Promise<Res<MemberPage>>,
  loadPending: () => Promise<Res<{ email: string }[]>>,
): Promise<{ ok: true; known: Known } | { ok: false; code: string }> {
  const members = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; ; page += 1) {
    if (page >= KNOWN_MAX_PAGES) return { ok: false, code: "too_many_pages" };
    const res = await loadPage(cursor);
    if (!res.ok) return res;
    for (const m of res.value.items) if (m.email) members.add(m.email.trim().toLowerCase());
    if (res.value.nextCursor === null) break;
    cursor = res.value.nextCursor;
  }
  const pending = await loadPending();
  if (!pending.ok) return pending;
  return {
    ok: true,
    known: {
      members,
      invited: new Set(pending.value.map((p) => p.email.trim().toLowerCase())),
    },
  };
}

export type PreviewSummary = Record<PreviewStatus, number>;

export function summary(rows: readonly PreviewRow[]): PreviewSummary {
  const out: PreviewSummary = { will: 0, invalid: 0, duplicate: 0, member: 0, invited: 0 };
  for (const r of rows) out[r.status] += 1;
  return out;
}

/** The rows "Retry failed" re-sends and "Copy failed addresses" copies. */
export function failedRows<T extends { status: string; email: string | null }>(
  rows: readonly T[],
): T[] {
  return rows.filter((r) => r.status === "rateLimited" || r.status === "notSent");
}

export function copyText(rows: readonly { email: string | null }[]): string {
  return rows.flatMap((r) => (r.email ? [r.email] : [])).join("\n");
}
