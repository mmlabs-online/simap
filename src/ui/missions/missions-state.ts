import type { IconName } from "@/lib/icons";
import {
  DECIDE_MAX_IDS,
  type ClaimStatus,
  type DecideReport,
  type MissionListItem,
  type PendingClaim,
} from "@/lib/points/missions";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { atLeastTier, type Tier } from "@/lib/tier";
import { missionsCopy } from "../copy/missions";
import { amountText, formatPoints, formatPointsDate } from "../points/history-format";

export type MissionsTab = "open" | "claims" | "manage";
export const DEFAULT_MISSIONS_TAB: MissionsTab = "open";

/** The Manage tab (Manager+) arrived with SIM-170 slice B. */
export const MANAGE_TAB_READY = true;

/** Open for everyone; My claims unless the account has no member row (D86); Manage for Manager+. */
export function missionsTabsFor(
  tier: Tier,
  superAdmin: boolean,
  manageReady: boolean = MANAGE_TAB_READY,
): readonly MissionsTab[] {
  const tabs: MissionsTab[] = ["open"];
  if (!superAdmin) tabs.push("claims");
  if (manageReady && atLeastTier(tier, "manager")) tabs.push("manage");
  return tabs;
}

/** Exactly one known, available value is kept; anything else (none, unknown, duplicate) is the Open tab. */
export function resolveMissionsTab(values: string[], tabs: readonly MissionsTab[]): MissionsTab {
  const [only] = values;
  return values.length === 1 && (tabs as readonly string[]).includes(only)
    ? (only as MissionsTab)
    : DEFAULT_MISSIONS_TAB;
}

/** The page URL for a tab; the default tab keeps the URL clean. */
export function missionsTabHref(pathname: string, tab: MissionsTab): string {
  return tab === DEFAULT_MISSIONS_TAB ? pathname : `${pathname}?tab=${tab}`;
}

export const tabId = (tab: MissionsTab) => `missions-tab-${tab}`;
export const panelId = (tab: MissionsTab) => `missions-panel-${tab}`;

export { nextTabIndex } from "../tab-keys";

export type ClaimControl =
  | { kind: "own" }
  | { kind: "none" }
  | { kind: "pending" }
  | { kind: "status"; status: Exclude<ClaimStatus, "pending"> }
  | { kind: "reason"; reason: "closed" | "full" | "pastDue" }
  | { kind: "done" };

/**
 * What a member sees instead of, or as, the Done button. The reasons are display only: the server's
 * `acceptsClaims` decides, and a 409 `mission_closed` is trusted over this. `today` is a UTC+7 day.
 */
export function claimControl(
  item: Pick<
    MissionListItem,
    "isMine" | "myClaim" | "status" | "dueDate" | "takenCount" | "maxClaimants" | "acceptsClaims"
  >,
  today: string,
  superAdmin: boolean,
): ClaimControl {
  if (item.isMine) return { kind: "own" };
  if (superAdmin) return { kind: "none" };
  if (item.myClaim) {
    return item.myClaim.status === "pending"
      ? { kind: "pending" }
      : { kind: "status", status: item.myClaim.status };
  }
  if (item.status === "closed") return { kind: "reason", reason: "closed" };
  if (item.dueDate !== null && item.dueDate < today) return { kind: "reason", reason: "pastDue" };
  if (item.maxClaimants !== null && item.takenCount >= item.maxClaimants) {
    return { kind: "reason", reason: "full" };
  }
  if (!item.acceptsClaims) return { kind: "reason", reason: "closed" };
  return { kind: "done" };
}

const STATUS_ICONS: Record<ClaimStatus, IconName> = {
  pending: "schedule",
  approved: "check",
  rejected: "block",
  withdrawn: "undo",
};

/** Text and icon, so a status is never told by colour alone. */
export const statusLabel = (status: ClaimStatus): { text: string; icon: IconName } => ({
  text: missionsCopy.status[status],
  icon: STATUS_ICONS[status],
});

export const rewardText = (points: number): string => missionsCopy.card.reward(amountText(points));

export const dueText = (dueDate: string | null): string =>
  dueDate === null ? missionsCopy.card.noDue : missionsCopy.card.due(formatPointsDate(dueDate));

export const claimedText = (taken: number, max: number | null): string =>
  max === null ? missionsCopy.card.claimed(taken) : missionsCopy.card.claimedOf(taken, max);

/** An ISO instant as its UTC+7 calendar day, "9 Dec 2026"; "" for an invalid instant. */
export function isoDayUtc7(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : formatPointsDate(workDateUtc7(d));
}

/** The host of an `https` link, or null for anything else. The link is only ever used as an anchor href. */
export function linkHost(link: string): string | null {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && u.hostname !== "" ? u.hostname : null;
  } catch {
    return null;
  }
}

/** The ids "Select all" picks: the first 100 pending claims (the API limit); `capped` when there are more. */
export function selectAllIds(pending: readonly Pick<PendingClaim, "id">[]): {
  ids: string[];
  capped: boolean;
} {
  return {
    ids: pending.slice(0, DECIDE_MAX_IDS).map((c) => c.id),
    capped: pending.length > DECIDE_MAX_IDS,
  };
}

/** After a reload only the ids that are still pending stay selected. */
export function pruneSelection(
  selected: ReadonlySet<string>,
  pending: readonly Pick<PendingClaim, "id">[],
): Set<string> {
  const present = new Set(pending.map((c) => c.id));
  return new Set([...selected].filter((id) => present.has(id)));
}

/** "+150 points" for `count` claims at `reward` each. */
export const totalPoints = (reward: number, count: number): string => rewardText(reward * count);

export type DecideSummary = {
  decision: "approve" | "reject";
  done: number;
  requested: number;
  tone: "status" | "alert";
  heading: string;
  skipped: { id: string; name: string; reason: string }[];
};

function skipReason(code: string, remaining: number | null): string {
  const r = missionsCopy.result.reasons;
  switch (code) {
    case "not_found":
    case "not_pending":
    case "own_claim":
    case "member_not_assignable":
      return r[code];
    case "over_budget":
      return remaining === null ? r.over_budget : r.overBudgetLeft(formatPoints(remaining));
    default:
      return r.unknown;
  }
}

/**
 * The result panel's content. Names come from the claims as they were when the decision was sent (the reload
 * drops decided rows). A replay counts as done. Nothing done is an alert.
 */
export function decideSummary(
  report: DecideReport,
  names: Readonly<Record<string, string | null>>,
): DecideSummary {
  const done = report.done.length;
  return {
    decision: report.decision,
    done,
    requested: report.requested,
    tone: done === 0 ? "alert" : "status",
    heading: missionsCopy.result.done(report.decision, done, report.requested),
    skipped: report.skipped.map((s) => ({
      id: s.id,
      name: names[s.id] ?? (s.id in names ? missionsCopy.claims.unknownMember : s.id),
      reason: skipReason(s.code, report.remaining),
    })),
  };
}
