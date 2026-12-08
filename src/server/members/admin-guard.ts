import "server-only";
import type { Pool } from "pg";
import type { Tier } from "@/lib/auth/tier";
import type { ApiErrorCode } from "@/lib/api/error";
import { decideAdminTarget } from "@/lib/members/admin-guard";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  IdentityConfigError,
  loadIdentityConfig,
  loadOrgMembersCredential,
} from "@/server/identity/config";
import { readAllOrgMembers, type ReadResult } from "@/server/identity/org-members";

export type GuardResult = { ok: true } | { ok: false; status: number; code: ApiErrorCode };

export type GuardDeps = {
  /** Test seam; defaults to the real Identity read with the sync credential. */
  read?: (orgId: string) => Promise<ReadResult | "off">;
};

async function defaultRead(orgId: string): Promise<ReadResult | "off"> {
  let cfg: { issuer: string; credential: string };
  try {
    const credential = loadOrgMembersCredential(process.env);
    if (credential === null) return "off";
    cfg = { issuer: loadIdentityConfig(process.env).issuer, credential };
  } catch (err) {
    if (!(err instanceof IdentityConfigError)) throw err;
    return "off";
  }
  return readAllOrgMembers({ ...cfg, orgId });
}

/**
 * D122/R6/R7: runs before any write. An Admin actor passes with no query and no Identity call. Otherwise the
 * target's role is read live from Identity `org_roles`, never from the stored role snapshot (D127). Fails closed.
 */
export async function guardAdminTarget(
  pool: Pool,
  scope: OrgScope,
  actorTier: Tier,
  id: string,
  deps: GuardDeps = {},
): Promise<GuardResult> {
  if (actorTier === "admin") return { ok: true };
  const { rows } = await orgQuery<{ sub: string }>(
    pool,
    scope,
    "select sub from members where org_id = $1 and id = $2",
    [id],
  );
  const target = rows[0];
  if (!target) return { ok: false, status: 404, code: "not_found" };
  const read = await (deps.read ?? defaultRead)(scope.orgId);
  if (read === "off") return { ok: false, status: 409, code: "not_allowed" };
  if (!read.ok) return { ok: false, status: 502, code: "identity_unavailable" };
  const d = decideAdminTarget({ actorTier, targetSub: target.sub, upstream: read.members });
  return d === "allow" ? { ok: true } : { ok: false, status: 409, code: "not_allowed" };
}
