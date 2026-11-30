import { defaultDisplayName } from "@/lib/validate/member";
import type { UpstreamMember } from "@/lib/validate/org-members";

export type LocalMember = {
  id: string;
  sub: string;
  email: string | null;
  displayName: string;
  profileConfirmed: boolean;
  leftOrgAt: string | null;
};

export type MemberCreate = { sub: string; email: string; displayName: string };
export type MemberUpdate = { id: string; sub: string; email?: string; displayName?: string };
export type MemberDiff = {
  create: MemberCreate[];
  update: MemberUpdate[];
  /** Local ids not listed upstream and not yet marked left. */
  leave: { id: string; sub: string }[];
  /** Local ids marked left that are listed upstream again. */
  returned: { id: string; sub: string }[];
};

const nfc = (s: string) => s.normalize("NFC");

/**
 * Pure diff of a complete upstream read against the org's local members (D16, D17, D34). Disabled upstream users
 * count as present but are never created and never change a row. A name is replaced only while the member never
 * confirmed one and it still equals the email default (a Manager edit is kept). Nothing is ever deleted.
 */
export function diffMembers(upstream: UpstreamMember[], local: LocalMember[]): MemberDiff {
  const out: MemberDiff = { create: [], update: [], leave: [], returned: [] };
  const bySub = new Map(local.map((m) => [m.sub, m]));
  const present = new Set<string>();
  for (const u of upstream) {
    present.add(u.sub);
    const m = bySub.get(u.sub);
    if (!m) {
      if (u.status === "active" && u.email !== null) {
        out.create.push({
          sub: u.sub,
          email: u.email,
          displayName: u.displayName ?? defaultDisplayName(u.email),
        });
      }
      continue;
    }
    if (m.leftOrgAt !== null) out.returned.push({ id: m.id, sub: m.sub });
    if (u.status !== "active" || u.email === null) continue;
    const upd: MemberUpdate = { id: m.id, sub: m.sub };
    if (m.email === null || nfc(m.email) !== nfc(u.email)) upd.email = u.email;
    const targetEmail = upd.email ?? m.email ?? u.email;
    const target = u.displayName ?? defaultDisplayName(targetEmail);
    const untouchedName =
      !m.profileConfirmed &&
      m.email !== null &&
      nfc(m.displayName) === nfc(defaultDisplayName(m.email));
    if (untouchedName && nfc(target) !== nfc(m.displayName)) upd.displayName = target;
    if (upd.email !== undefined || upd.displayName !== undefined) out.update.push(upd);
  }
  for (const m of local) {
    if (!present.has(m.sub) && m.leftOrgAt === null) out.leave.push({ id: m.id, sub: m.sub });
  }
  return out;
}
