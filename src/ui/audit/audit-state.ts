import { dayRangeToInstants } from "@/lib/audit/day-range";
import { AUDIT_LIMITS, type AuditActor } from "@/lib/audit/types";
import { atLeastTier, type Tier } from "@/lib/tier";
import { auditCopy } from "../copy/audit";
import type { AuditQuery } from "./audit-api";

export type AuditFilterState = { actor: string; entity: string; fromDay: string; toDay: string };

export const EMPTY_FILTERS: AuditFilterState = { actor: "", entity: "", fromDay: "", toDay: "" };

const META_VALUE_MAX = 80;

/** Only Admins open the page (the API enforces it too). */
export function canViewAudit(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

/** The API query for the filter state, or null when the date range is invalid. */
export function toApiFilter(state: AuditFilterState): AuditQuery | null {
  const range = dayRangeToInstants(state.fromDay, state.toDay);
  if (range === null) return null;
  return {
    ...(state.actor ? { actor: state.actor } : {}),
    ...(state.entity ? { entity: state.entity } : {}),
    ...range,
    limit: AUDIT_LIMITS.defaultLimit,
  };
}

const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** A stored UTC instant shown in Asia/Ho_Chi_Minh (D35), e.g. `06 Mar 2026, 00:30`. */
export function formatAuditTime(at: string): string {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at : TIME_FORMAT.format(d);
}

/** Display name as is; a member without one shows "Unknown member" plus the first 8 chars of the sub. */
export function actorLabel(actor: AuditActor): string {
  return actor.displayName ?? `${auditCopy.unknownMember} ${actor.sub.slice(0, 8)}`;
}

const isMuteRow = (action: string | undefined) => action?.startsWith("chat.mute") === true;

/**
 * A member named in a chat mute row: the name and the first 8 chars of the id, because members choose their own display
 * name and could take a colleague's. Without a name, "Unknown member" and the same 8 chars.
 */
export function personLabel(id: string, people: Record<string, string> = {}): string {
  return Object.hasOwn(people, id) && people[id]!.trim() !== ""
    ? `${people[id]!} (${id.slice(0, 8)})`
    : `${auditCopy.unknownMember} ${id.slice(0, 8)}`;
}

/** The readable form of a chat mute detail, names never cut; null = show as any other detail. */
function muteEntry(
  k: string,
  v: unknown,
  action: string,
  people?: Record<string, string>,
): [string, string] | null {
  const copy = auditCopy.muteDetails;
  if (k === "startedBy" && typeof v === "string") return [copy.startedBy, personLabel(v, people)];
  if ((k === "voters" || k === "decliners") && Array.isArray(v)) {
    return [copy[k], v.map((id) => personLabel(String(id), people)).join(", ")];
  }
  if (k === "endsAt" && typeof v === "string") {
    return [action === "chat.mute.end" ? copy.wouldEnd : copy.endsAt, formatAuditTime(v)];
  }
  return null;
}

function show(v: unknown): string {
  const s = typeof v === "string" ? v : (JSON.stringify(v) ?? String(v));
  return s.length > META_VALUE_MAX ? `${s.slice(0, META_VALUE_MAX - 1)}…` : s;
}

const isAiRun = (action: string) =>
  action === "ai_layout.generated" || action === "ai_layout.refused";

/** The caption of an AI layout run that sent the room's plan image (LAY-08 phase 2); else null. */
export function aiRunImageNote(
  action: string,
  meta: Record<string, unknown> | null,
): string | null {
  return isAiRun(action) && meta !== null && typeof meta === "object" && meta.image === true
    ? auditCopy.withPlanImage
    : null;
}

/** `meta` as text pairs for display; null or non-object -> none. The `image` flag of AI runs is shown as a caption. */
export function metaEntries(
  meta: Record<string, unknown> | null,
  action?: string,
  people?: Record<string, string>,
): [string, string][] {
  if (meta === null || typeof meta !== "object") return [];
  const hideImage = action !== undefined && isAiRun(action);
  return Object.entries(meta)
    .filter(([k]) => !(hideImage && k === "image"))
    .map(([k, v]) => (isMuteRow(action) && muteEntry(k, v, action!, people)) || [k, show(v)]);
}
