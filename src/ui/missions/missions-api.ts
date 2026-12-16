import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type {
  ClaimStatus,
  DecideBody,
  DecideReport,
  MissionCreateBody,
  MissionDetail,
  MissionEditBody,
  MissionField,
  MissionListItem,
  MissionPage,
  MissionStatus,
  MyClaim,
  PendingClaim,
} from "@/lib/points/missions";
import type { PointsMemberResult, PointsPage } from "../points/points-member-api";

export const MISSIONS_PAGE_SIZE = 20;

/** The shared result shape, widened with the mission field of an `invalid_mission` refusal. */
export type MissionsResult<T> =
  | Extract<PointsMemberResult<T>, { ok: true }>
  | (Extract<PointsMemberResult<T>, { ok: false }> & { field?: MissionField });

export type MissionListPage = MissionPage & { waiting: number | null };

const FIELDS: readonly string[] = ["title", "description", "link", "maxClaimants", "dueDate"];
const CLAIM_STATUSES: readonly string[] = ["pending", "approved", "rejected", "withdrawn"];

const fail = (code: string, status: number | null = null): MissionsResult<never> => ({
  ok: false,
  code,
  status,
});

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const strOrNull = (v: unknown) => v === null || isStr(v);
const numOrNull = (v: unknown) => v === null || isNum(v);
const isClaimStatus = (v: unknown): v is ClaimStatus => isStr(v) && CLAIM_STATUSES.includes(v);
const isMissionStatus = (v: unknown): v is MissionStatus => v === "open" || v === "closed";
const person = (v: unknown) => isRecord(v) && isStr(v.id) && strOrNull(v.displayName ?? null);

function isListItem(v: unknown): v is MissionListItem {
  if (!isRecord(v)) return false;
  const claim = v.myClaim;
  return (
    isStr(v.id) &&
    isStr(v.title) &&
    isStr(v.description) &&
    strOrNull(v.link) &&
    isNum(v.rewardPoints) &&
    numOrNull(v.maxClaimants) &&
    strOrNull(v.dueDate) &&
    isMissionStatus(v.status) &&
    person(v.createdBy) &&
    isNum(v.takenCount) &&
    typeof v.acceptsClaims === "boolean" &&
    typeof v.isMine === "boolean" &&
    typeof v.canManage === "boolean" &&
    numOrNull(v.pendingCount) &&
    (claim === null || (isRecord(claim) && isStr(claim.id) && isClaimStatus(claim.status)))
  );
}

function isMyClaim(v: unknown): v is MyClaim {
  return (
    isRecord(v) &&
    isStr(v.id) &&
    isClaimStatus(v.status) &&
    strOrNull(v.note) &&
    isStr(v.createdAt) &&
    strOrNull(v.decidedAt) &&
    isRecord(v.mission) &&
    isStr(v.mission.id) &&
    isStr(v.mission.title) &&
    isMissionStatus(v.mission.status) &&
    isNum(v.mission.rewardPoints)
  );
}

const isPending = (v: unknown): v is PendingClaim =>
  isRecord(v) && isStr(v.id) && person(v.member) && isStr(v.createdAt);

function pageOf<T>(b: unknown, ok: (v: unknown) => v is T): PointsPage<T> | undefined {
  if (!isRecord(b) || !Array.isArray(b.items) || !b.items.every(ok)) return undefined;
  if (b.nextCursor !== null && !isStr(b.nextCursor)) return undefined;
  return { items: b.items, nextCursor: b.nextCursor };
}

function readOpen(b: unknown): MissionListPage | undefined {
  const page = pageOf(b, isListItem);
  if (!page || !isRecord(b) || !numOrNull(b.waiting)) return undefined;
  return { ...page, waiting: b.waiting as number | null };
}

const readManage = (b: unknown) => pageOf(b, isListItem);
const readMyClaims = (b: unknown) => pageOf(b, isMyClaim);

function readMission(b: unknown): { mission: MissionListItem } | undefined {
  return isRecord(b) && isListItem(b.mission) ? { mission: b.mission } : undefined;
}

function readDetail(b: unknown): { mission: MissionDetail } | undefined {
  if (!isRecord(b) || !isListItem(b.mission)) return undefined;
  const pc = (b.mission as Rec).pendingClaims;
  if (pc !== null && !(Array.isArray(pc) && pc.every(isPending))) return undefined;
  return { mission: b.mission as MissionDetail };
}

function readClaim(b: unknown): { claim: MyClaim } | undefined {
  return isRecord(b) && isMyClaim(b.claim) ? { claim: b.claim } : undefined;
}

const SKIP_CODES: readonly string[] = [
  "not_found",
  "not_pending",
  "own_claim",
  "member_not_assignable",
  "over_budget",
];

function readReport(b: unknown): DecideReport | undefined {
  if (!isRecord(b)) return undefined;
  const { decision, requested, done, skipped, remaining } = b;
  if (decision !== "approve" && decision !== "reject") return undefined;
  if (!isNum(requested) || !numOrNull(remaining)) return undefined;
  if (!Array.isArray(done) || !Array.isArray(skipped)) return undefined;
  const doneOk = done.every(
    (d) =>
      isRecord(d) && isStr(d.id) && strOrNull(d.ledgerEntryId) && typeof d.replay === "boolean",
  );
  const skippedOk = skipped.every(
    (s) => isRecord(s) && isStr(s.id) && isStr(s.code) && SKIP_CODES.includes(s.code),
  );
  return doneOk && skippedOk ? (b as unknown as DecideReport) : undefined;
}

async function errorBody(res: Response): Promise<Rec> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    return isRecord(e) ? e : {};
  } catch {
    return {};
  }
}

const query = (before?: string) =>
  `?limit=${MISSIONS_PAGE_SIZE}${before === undefined ? "" : `&before=${encodeURIComponent(before)}`}`;

const withBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Missions calls (PTS-06). Every method resolves and never throws; no request ids (SIM-169 takes none). */
export function createMissionsApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    read: (body: unknown) => T | undefined,
    init?: RequestInit,
  ): Promise<MissionsResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) {
      const e = await errorBody(res);
      const out: MissionsResult<never> & { ok: false } = {
        ok: false,
        code: isStr(e.code) ? e.code : "internal",
        status: res.status,
      };
      if (e.limit === "per_grant") out.limit = e.limit;
      // "monthly" = the code of a previous server during rollout (D208).
      else if (e.limit === "weekly" || e.limit === "monthly") out.limit = "weekly";
      if (isNum(e.cap)) out.cap = e.cap;
      if (isNum(e.remaining) || e.remaining === null) out.remaining = e.remaining as number | null;
      if (isStr(e.field) && FIELDS.includes(e.field)) out.field = e.field as MissionField;
      return out;
    }
    let value: T | undefined;
    try {
      value = read(await res.json());
    } catch {
      value = undefined;
    }
    return value === undefined
      ? fail("internal", res.status)
      : { ok: true, value, status: res.status };
  }

  const id = (v: string) => encodeURIComponent(v);
  const base = (missionId: string) => `/api/missions/${id(missionId)}`;

  return {
    open: (before?: string) => call(`/api/missions${query(before)}`, readOpen),
    manage: (before?: string) => call(`/api/missions/manage${query(before)}`, readManage),
    myClaims: (before?: string) => call(`/api/missions/my-claims${query(before)}`, readMyClaims),
    detail: (missionId: string) => call(base(missionId), readDetail),
    create: (body: MissionCreateBody) => call("/api/missions", readMission, withBody("POST", body)),
    edit: (missionId: string, body: MissionEditBody) =>
      call(base(missionId), readMission, withBody("PATCH", body)),
    close: (missionId: string) => call(`${base(missionId)}/close`, readMission, { method: "POST" }),
    claim: (missionId: string) => call(`${base(missionId)}/claims`, readClaim, { method: "POST" }),
    withdraw: (missionId: string) =>
      call(`${base(missionId)}/claims/mine`, readClaim, { method: "DELETE" }),
    decide: (missionId: string, body: DecideBody) =>
      call(`${base(missionId)}/claims/decide`, readReport, withBody("POST", body)),
  };
}

export type MissionsApi = ReturnType<typeof createMissionsApi>;
