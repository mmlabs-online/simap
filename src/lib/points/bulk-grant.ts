/** PTS-15: the pure per-member rules shared by the single grant and the Admin bulk grant. */
export const BULK_GRANT_MAX_IDS = 1000;
export const BULK_GRANT_BODY_MAX_BYTES = 131_072;
export const BULK_GRANT_CHUNK = 500;

export type BulkGrantSkipCode = "self_grant" | "inactive" | "not_found" | "not_allowed";
export type BulkGrantSkip = { id: string; code: BulkGrantSkipCode };
export type BulkGrantReport = { granted: number; skipped: BulkGrantSkip[] };
export type BulkGrantPreview = { recipients: number; ownMemberId: string | null };

export type GrantTargetMember = {
  id: string;
  sub: string;
  status: string;
  left_org_at: unknown;
  removal_requested_at: unknown;
};

/** MEM-01: an active member who has not left and has no removal pending can receive points. */
export function isGrantableMember(
  m: Pick<GrantTargetMember, "status" | "left_org_at" | "removal_requested_at">,
): boolean {
  return m.status === "active" && m.left_org_at === null && m.removal_requested_at === null;
}

export type GrantTargetKind =
  | "not_found"
  | "self_grant"
  | "replay"
  | "not_allowed"
  | "inactive"
  | "grant";

/**
 * The single-grant order (PTS-03): missing, self, a prior row under the D168 key (same actor = replay, other actor =
 * not_allowed), not assignable, else grant. `prior` is the row stored for (member, grant, requestId) or null.
 */
export function classifyGrantTarget(a: {
  member: GrantTargetMember | null | undefined;
  callerSub: string;
  prior: { actor: string } | null | undefined;
}): GrantTargetKind {
  const { member, callerSub, prior } = a;
  if (!member) return "not_found";
  if (member.sub === callerSub) return "self_grant";
  if (prior) return prior.actor === callerSub ? "replay" : "not_allowed";
  return isGrantableMember(member) ? "grant" : "inactive";
}

/**
 * Decides every requested member. `ids` = the deduped request order (ids mode) or null (`all`: the resolved `members`
 * in their order; the caller is never reported). Replays by the caller count as granted and are not inserted.
 */
export function planBulkGrant(a: {
  ids: readonly string[] | null;
  members: readonly GrantTargetMember[];
  callerSub: string;
  priors: ReadonlyMap<string, { actor: string }>;
}): { toInsert: string[]; replayed: number; skipped: BulkGrantSkip[] } {
  const byId = new Map(a.members.map((m) => [m.id, m]));
  const order = a.ids ? [...new Set(a.ids)] : a.members.map((m) => m.id);
  const toInsert: string[] = [];
  const skipped: BulkGrantSkip[] = [];
  let replayed = 0;
  for (const id of order) {
    const kind = classifyGrantTarget({
      member: byId.get(id),
      callerSub: a.callerSub,
      prior: a.priors.get(id),
    });
    if (kind === "grant") toInsert.push(id);
    else if (kind === "replay") replayed++;
    else if (kind === "self_grant" && a.ids === null) continue;
    else skipped.push({ id, code: kind });
  }
  return { toInsert, replayed, skipped };
}

export function chunk<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}
