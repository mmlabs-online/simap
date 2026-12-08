import type { Tier } from "@/lib/auth/tier";
import type { UpstreamMember } from "@/lib/validate/org-members";

/**
 * D122: only an Admin may deactivate or reactivate a member whose tier is Admin. The target's tier comes from the
 * live Identity read (`org_roles`), never from the stored role snapshot (D127). A target missing from the list
 * (left the org) counts as non-Admin; an Admin actor is always allowed. An unreadable role (`undefined`) is
 * treated as Admin for a non-Admin actor (fail closed).
 */
export function decideAdminTarget(input: {
  actorTier: Tier;
  targetSub: string;
  upstream: readonly UpstreamMember[];
}): "allow" | "refuse" {
  if (input.actorTier === "admin") return "allow";
  const target = input.upstream.find((m) => m.sub === input.targetSub);
  if (!target) return "allow";
  return target.tier === undefined || target.tier === "admin" ? "refuse" : "allow";
}
