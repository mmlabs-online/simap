import { tierFromOrgRoles, type Tier } from "@/lib/auth/tier";
import { normalizeDisplayName } from "./member";
import { isCanonicalUuid } from "./uuid";

export type UpstreamMember = {
  sub: string;
  email: string | null;
  displayName: string | null;
  status: "active" | "disabled";
  /** Role snapshot from `org_roles` (D127); undefined when the field is absent or malformed. Never authorizes. */
  tier?: Tier | null;
};

export const EMAIL_MAX = 254;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const validEmail = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length > 0 &&
  v.length <= EMAIL_MAX &&
  v.includes("@") &&
  !/\s/u.test(v);

/**
 * One page of the Identity members read (untrusted). Any structural fault rejects the whole page (null): a
 * partial page must never drive the sync. Extra fields are ignored. Disabled users carry no email or name
 * upstream, so both are dropped for them. A display name that is not valid for simap becomes null. `org_roles`
 * (optional, non-authoritative) becomes `tier`; a missing or malformed list gives undefined and never rejects the page.
 */
export function parseOrgMembersPage(
  json: unknown,
  limit: number,
): { items: UpstreamMember[] } | null {
  if (!isPlainObject(json) || !Array.isArray(json.items) || json.items.length > limit) return null;
  const seen = new Set<string>();
  const items: UpstreamMember[] = [];
  for (const raw of json.items) {
    if (!isPlainObject(raw) || typeof raw.user_id !== "string") return null;
    const sub = raw.user_id.toLowerCase();
    if (!isCanonicalUuid(sub) || seen.has(sub)) return null;
    seen.add(sub);
    if (raw.status !== "active" && raw.status !== "disabled") return null;
    const tier =
      Array.isArray(raw.org_roles) && raw.org_roles.every((r) => typeof r === "string")
        ? tierFromOrgRoles(raw.org_roles as string[])
        : undefined;
    if (raw.status === "disabled") {
      items.push({ sub, email: null, displayName: null, status: "disabled", tier });
      continue;
    }
    if (!validEmail(raw.email)) return null;
    items.push({
      sub,
      email: raw.email,
      displayName: normalizeDisplayName(raw.display_name),
      status: "active",
      tier,
    });
  }
  return { items };
}
