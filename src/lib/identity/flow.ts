import type { ApiErrorCode } from "@/lib/api/error";
import { ApiAccessError } from "@/lib/api/fetch";
import { effectiveEffects, parseSeason, type EffectKey, type Season } from "@/lib/season";
import { readAnnouncementField } from "@/lib/announcements/member-state";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { UUID_RE } from "./device-keys";
import { TIERS } from "@/lib/tier";
import type { Tier } from "@/lib/tier";
import type { AuthError } from "./types";

/** Which screen the sign-in gate shows next. Decisions only; the gate does the effects. */
export type GateView =
  | { kind: "checking" }
  | { kind: "signIn"; error?: AuthError; relistAccounts?: boolean }
  | { kind: "join"; error?: AuthError }
  | { kind: "unverified" }
  | { kind: "pickOrg"; error: AuthError }
  | { kind: "retry"; error: AuthError };

const RETRY_CODES: AuthError["code"][] = ["network", "rate_limited", "unknown"];
const JOIN_ERROR_CODES: AuthError["code"][] = [
  "join_closed",
  "join_rejected",
  "join_queue_full",
  "join_unavailable",
];

/** Where a failed `/token` (or join) call leaves the user. `hasAccount`: an account id is stored on this device. */
export function viewForTokenError(err: AuthError, hasAccount: boolean): GateView {
  if (err.code === "not_member" && err.joinAvailable === true && hasAccount)
    return { kind: "join" };
  if (err.code === "email_unverified" && hasAccount) return { kind: "unverified" };
  if (err.code === "org_access_denied")
    return hasAccount && err.orgId
      ? { kind: "pickOrg", error: err }
      : { kind: "retry", error: { code: "unknown" } };
  if (err.code === "session_invalid") return { kind: "signIn", error: err, relistAccounts: true };
  if (RETRY_CODES.includes(err.code)) return { kind: "retry", error: err };
  if (JOIN_ERROR_CODES.includes(err.code) && hasAccount) return { kind: "join", error: err };
  return { kind: "signIn", error: err };
}

/** Start state: restore from the stored account id, else the sign-in page. */
export const initialView = (hasAccountId: boolean): GateView =>
  hasAccountId ? { kind: "checking" } : { kind: "signIn" };

/** Outcome of `GET /api/me` as the gate sees it. `network`: the request threw. */
export type MeResult =
  | { network: true }
  | {
      network?: false;
      status: number;
      code?: ApiErrorCode | string;
      me?: {
        tier: Tier;
        email: string;
        member?: { id?: string; displayName: string; needsProfile: boolean };
        org?: string;
        season?: Season | null;
        effects?: EffectKey[];
        superAdmin?: true;
        /** Sent to Admins while the org's maintenance switch is on (SHL-08). */
        maintenance?: true;
        /** Absent = not read (keep the previous state); `null` = no current announcement. */
        announcement?: MemberAnnouncement | null;
      };
    };

export type MeView =
  | {
      kind: "ready";
      tier: Tier;
      email: string;
      org: string | null;
      season: Season | null;
      effects: EffectKey[];
      superAdmin?: true;
      maintenance?: true;
      displayName?: string;
      announcement?: MemberAnnouncement | null;
    }
  | { kind: "profile"; tier: Tier; email: string; displayName: string }
  | { kind: "needOrg" }
  | { kind: "noAccess"; code: "forbidden" | "member_deactivated" }
  | { kind: "maintenance" }
  | { kind: "signedOut"; error: AuthError }
  | { kind: "retry"; error: AuthError };

/** Maps the `/api/me` answer to a gate state. Anything unexpected fails closed (no access). */
export function viewForMe(result: MeResult): MeView {
  if (result.network) return { kind: "retry", error: { code: "network" } };
  if (result.status === 200 && result.me) {
    const { member } = result.me;
    if (member?.needsProfile === true)
      return {
        kind: "profile",
        tier: result.me.tier,
        email: result.me.email,
        displayName: member.displayName,
      };
    return {
      kind: "ready",
      tier: result.me.tier,
      email: result.me.email,
      org: result.me.org ?? null,
      season: result.me.season ?? null,
      effects: result.me.effects ?? [],
      ...(result.me.superAdmin ? { superAdmin: true as const } : {}),
      ...(result.me.maintenance ? { maintenance: true as const } : {}),
      ...(member?.displayName ? { displayName: member.displayName } : {}),
      ...(result.me.announcement !== undefined ? { announcement: result.me.announcement } : {}),
    };
  }
  if (result.status === 401) return { kind: "signedOut", error: { code: "no_access" } };
  if (result.status === 403) {
    if (result.code === "org_required") return { kind: "needOrg" };
    if (result.code === "member_deactivated")
      return { kind: "noAccess", code: "member_deactivated" };
    if (result.code === "org_maintenance") return { kind: "maintenance" };
    return { kind: "noAccess", code: "forbidden" };
  }
  if (result.status >= 500) return { kind: "retry", error: { code: "unknown" } };
  return { kind: "noAccess", code: "forbidden" };
}

const isAuthError = (e: unknown): e is AuthError =>
  typeof e === "object" && e !== null && typeof (e as AuthError).code === "string";

/**
 * Maps what `apiFetch("/api/me")` throws. An access error from simap goes through `viewForMe`; an `AuthError` from
 * `getToken` through `viewForTokenError`; anything else (network failure, abort) means "try again", never "no access".
 */
export function meErrorView(err: unknown, hasAccount: boolean): GateView | MeView {
  if (err instanceof ApiAccessError) {
    if (err.code === "signed_out") return { kind: "signIn" };
    if (err.code === "unauthenticated") return viewForMe({ status: 401 });
    return viewForMe({ status: 403, code: err.code });
  }
  if (isAuthError(err)) return viewForTokenError(err, hasAccount);
  return viewForMe({ network: true });
}

/** Reads the `/api/me` response into a `MeResult` (never throws; an unreadable body fails closed in `viewForMe`). */
export async function readMeResult(res: Response): Promise<MeResult> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // no JSON body
  }
  const obj = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const errorCode = (obj.error as { code?: unknown } | null | undefined)?.code;
  const tier = TIERS.find((t) => t === obj.tier);
  const m =
    typeof obj.member === "object" && obj.member !== null
      ? (obj.member as { id?: unknown; displayName?: unknown; needsProfile?: unknown })
      : null;
  const member =
    m && typeof m.displayName === "string" && typeof m.needsProfile === "boolean"
      ? {
          ...(typeof m.id === "string" ? { id: m.id } : {}),
          displayName: m.displayName,
          needsProfile: m.needsProfile,
        }
      : undefined;
  const announcement = readAnnouncementField(obj);
  const me =
    res.status === 200 && tier && typeof obj.email === "string"
      ? {
          tier,
          email: obj.email,
          member,
          ...(typeof obj.org === "string" && UUID_RE.test(obj.org)
            ? { org: obj.org.toLowerCase() }
            : {}),
          season: parseSeason(obj.season),
          effects: effectiveEffects(obj.season, obj.effects),
          ...(obj.access === "super_admin" ? { superAdmin: true as const } : {}),
          ...(obj.maintenance === true ? { maintenance: true as const } : {}),
          ...(announcement !== undefined ? { announcement } : {}),
        }
      : undefined;
  return {
    status: res.status,
    code: typeof errorCode === "string" ? errorCode : undefined,
    me,
  };
}
