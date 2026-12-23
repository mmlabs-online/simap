import type { MemberAnnouncement } from "./announcements/types";
import type { EffectKey, Season } from "./season";
import type { Tier } from "./tier";

/** What the shell knows about the signed-in user. `null` means signed out. */
export type Session = {
  tier: Tier;
  email: string;
  orgName?: string;
  /** The member's display name (header avatar initials); absent = fall back to the email local part. */
  displayName?: string;
  devToken?: DevBadge;
  /** The token's org id and its season (SHL-04); optional so existing literals compile. */
  orgId?: string;
  season?: Season | null;
  effects?: EffectKey[];
  /** The token's org access is the D86 super-admin grant (no member row); only used to skip member-only calls. */
  superAdmin?: true;
  /** The org's maintenance switch is on; `/api/me` sends it to Admins only (SHL-08). */
  maintenance?: true;
  /** The current announcement as the last `/api/me` read saw it (NTF-02); absent = not read, `null` = none. */
  announcement?: MemberAnnouncement | null;
};
/**
 * Set only by the dev-token gate (SIM-028.1). Carries its own text, so the shell holds no dev-only strings; `prod` is
 * the red "Production data" variant (`pnpm dev:prod`). It only changes the badge and grants nothing.
 */
export type DevBadge = { label: string; tooltip: string; prod?: true };

/**
 * Sets the maintenance flag of `orgId`'s session. Returns the same object for another org (a save that settles after an
 * org switch must not mark the new one) or when nothing changes.
 */
export function withMaintenance(session: Session, orgId: string | undefined, on: boolean): Session {
  if (session.orgId !== orgId || (session.maintenance === true) === on) return session;
  const { maintenance: _old, ...rest } = session;
  return on ? { ...rest, maintenance: true } : rest;
}
