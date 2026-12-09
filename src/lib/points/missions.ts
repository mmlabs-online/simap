import type { Tier } from "@/lib/auth/tier";
import type { PointsSettings } from "@/lib/points/settings";

export const MISSION_TITLE_MAX = 100;
export const MISSION_DESCRIPTION_MAX = 1000;
/** Matches the `missions_link_check` database constraint. */
export const MISSION_LINK_MAX = 2048;
export const MISSION_MAX_CLAIMANTS_MAX = 1000;

export type MissionStatus = "open" | "closed";
export type ClaimStatus = "pending" | "approved" | "rejected" | "withdrawn";
export type Mission = {
  id: string;
  title: string;
  description: string;
  link: string | null;
  rewardPoints: number;
  maxClaimants: number | null;
  /** "YYYY-MM-DD", a UTC+7 calendar day, inclusive. */
  dueDate: string | null;
  status: MissionStatus;
  /** Member id, never a sub. */
  createdBy: { id: string; displayName: string | null };
  createdAt: string;
  closedAt: string | null;
  /** Pending + approved claims. */
  takenCount: number;
  /** Open, not past due, not full (server "today" in UTC+7). */
  acceptsClaims: boolean;
};
export type MissionListItem = Mission & {
  myClaim: { id: string; status: ClaimStatus } | null;
  /** The caller created it (hide Done). */
  isMine: boolean;
  /** Creator or Admin: may edit, close and decide. */
  canManage: boolean;
  /** Pending claims; null unless `canManage`. */
  pendingCount: number | null;
};
export type PendingClaim = {
  id: string;
  member: { id: string; displayName: string | null };
  createdAt: string;
};
export type MissionDetail = MissionListItem & {
  /** Oldest first; null unless `canManage`. */
  pendingClaims: PendingClaim[] | null;
};
export type MyClaim = {
  id: string;
  status: ClaimStatus;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  mission: { id: string; title: string; status: MissionStatus; rewardPoints: number };
};
export type MissionPage = { items: MissionListItem[]; nextCursor: string | null };
export type MissionListResponse = MissionPage & {
  /** Pending claims on missions the caller created; null for tier user or a memberless caller. */
  waiting: number | null;
};

export type MissionCreateBody = {
  title: string;
  description?: string;
  link?: string | null;
  rewardPoints: number;
  maxClaimants?: number | null;
  dueDate?: string | null;
};
export type MissionEditBody = Partial<MissionCreateBody>;
export type MissionField = "title" | "description" | "link" | "maxClaimants" | "dueDate";

/** PTS-03: the per-grant cap a mission reward is checked against, by the creator's (or editor's) token tier. */
export function missionRewardCap(
  tier: "manager" | "admin",
  settings: Pick<PointsSettings, "managerGrantCap" | "adminGrantCap">,
): number {
  return tier === "admin" ? settings.adminGrantCap : settings.managerGrantCap;
}

/** PTS-06: the creator or any Admin may edit, close and decide. `tier` is the token's (D127). */
export function mayManageMission(
  caller: { tier: Tier; memberId: string | null },
  createdById: string,
): boolean {
  if (caller.tier === "admin") return true;
  return caller.tier === "manager" && caller.memberId !== null && caller.memberId === createdById;
}

export const DECIDE_MAX_IDS = 100;
export type DecideBody = {
  decision: "approve" | "reject";
  /** 1-100 canonical UUIDs (counted before dedupe); deduped, first-seen order. */
  claimIds: string[];
  /** "" / whitespace / null become null; else NFC, trimmed, one line, 1-200 code points. */
  note?: string | null;
};
export type MissionSkipCode =
  | "not_found" // not a claim of this mission in this org (includes another org's id)
  | "not_pending" // withdrawn, or already decided the other way
  | "own_claim" // approver is the claimant (approve only; PTS-03 no self-grant)
  | "member_not_assignable" // claimant deactivated / left / removal pending (approve only; OQ-141)
  | "over_budget"; // Manager monthly budget left < reward (approve only)
export type DecideReport = {
  decision: "approve" | "reject";
  requested: number;
  /** `ledgerEntryId` is set for approvals; `replay` = already in this state, nothing written. */
  done: { id: string; ledgerEntryId: string | null; replay: boolean }[];
  skipped: { id: string; code: MissionSkipCode }[];
  /** The Manager's monthly budget left after the call; null for Admin. */
  remaining: number | null;
};
