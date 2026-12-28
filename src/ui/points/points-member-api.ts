import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import {
  POINTS_PAGE_DEFAULT,
  type GrantedItem,
  type PointsBalanceDto,
  type PointsHistoryItem,
  type PointsPublicSettings,
} from "@/lib/points/history";
import {
  LIMIT_MIN,
  MUSIC_PRICE_KEYS,
  MUSIC_PRICE_MAX,
  MUSIC_PRICE_MIN,
  POINTS_VALUE_MAX,
  SETTINGS_INT_MAX,
} from "@/lib/points/settings";
import type { OwnedItemsDto, UnlockResponse } from "@/lib/points/shop";
import type { RankingDto, AnyRankingBoard } from "@/lib/points/ranking";
import type { BulkGrantPreview, BulkGrantReport } from "@/lib/points/bulk-grant";
import type { GiftSendResponse } from "@/lib/points/gifts";
import type { GiftInput, GrantInput, ReversalInput } from "@/lib/validate/points";
import type { BulkGrantBody } from "./bulk-grant-form";
import type { GrantLimits } from "./grant-form";
import type { LotteryRule } from "./cookie-rules-rows";
import { minutesToTime } from "./points-state";

export type PointsMemberResult<T> =
  | { ok: true; value: T; status: number }
  | {
      ok: false;
      code: string;
      /** null: no HTTP answer (network, access error). */
      status: number | null;
      limit?: "per_grant" | "weekly";
      cap?: number;
      remaining?: number | null;
    };

export type PointsPage<T> = { items: T[]; nextCursor: string | null };
export type AdminMemberPoints = PointsBalanceDto & {
  member: { id: string; displayName: string | null; active: boolean };
  /** Left out of Top Hoa Hậu (D253). Absent from a previous server: no switch. */
  earnersHidden?: boolean;
};
const readEarnersHidden = (b: unknown): boolean | undefined =>
  isRecord(b) && typeof b.earnersHidden === "boolean" ? b.earnersHidden : undefined;

const fail = (code: string, status: number | null = null): PointsMemberResult<never> => ({
  ok: false,
  code,
  status,
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numOrNull = (v: unknown) => v === null || isNum(v);

const isBalance = (b: Record<string, unknown>) =>
  typeof b.month === "string" &&
  isNum(b.spend) &&
  isNum(b.earnedThisMonth) &&
  isNum(b.earnedAllTime);

function readPage<T>(b: unknown): PointsPage<T> | undefined {
  if (!isRecord(b) || !Array.isArray(b.items)) return undefined;
  if (b.nextCursor !== null && typeof b.nextCursor !== "string") return undefined;
  return { items: b.items as T[], nextCursor: b.nextCursor };
}

const isPrice = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= MUSIC_PRICE_MIN && v <= MUSIC_PRICE_MAX;
const readSettings = (b: unknown) =>
  isRecord(b) && typeof b.enabled === "boolean" && MUSIC_PRICE_KEYS.every((k) => isPrice(b[k]))
    ? (b as PointsPublicSettings)
    : undefined;
const BOOL_KEYS = [
  "enabled",
  "checkinOn",
  "checkinEarlyOn",
  "deviceReturnOnTimeOn",
  "profileCompleteOn",
] as const;
const POINT_KEYS = [
  "checkinPoints",
  "checkinEarlyPoints",
  "deviceReturnOnTimePoints",
  "profileCompletePoints",
  "kudosPoints",
] as const;
const isInt = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** The strict reader of the Cookie rules page (PTS-13): all 17 public keys checked (a previous server has no `eventRankingOn`: off); extra keys are dropped. */
export function readPublicSettings(b: unknown): PointsPublicSettings | undefined {
  if (!isRecord(b)) return undefined;
  if (!BOOL_KEYS.every((k) => typeof b[k] === "boolean")) return undefined;
  if (!POINT_KEYS.every((k) => isInt(b[k], 0, POINTS_VALUE_MAX))) return undefined;
  if (!MUSIC_PRICE_KEYS.every((k) => isPrice(b[k]))) return undefined;
  if (typeof b.checkinCutoffMinutes !== "number" || minutesToTime(b.checkinCutoffMinutes) === null)
    return undefined;
  if (!isInt(b.kudosWeeklyBudget, LIMIT_MIN.kudosWeeklyBudget, SETTINGS_INT_MAX)) return undefined;
  if (!isInt(b.kudosPairLimit, LIMIT_MIN.kudosPairLimit, SETTINGS_INT_MAX)) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of [
    ...BOOL_KEYS,
    ...POINT_KEYS,
    ...MUSIC_PRICE_KEYS,
    "checkinCutoffMinutes",
    "kudosWeeklyBudget",
    "kudosPairLimit",
  ]) {
    out[k] = b[k];
  }
  out.eventRankingOn = b.eventRankingOn === true;
  return out as PointsPublicSettings;
}
const readBalance = (b: unknown) =>
  isRecord(b) && isBalance(b) ? (b as PointsBalanceDto) : undefined;
/** `weeklyBudget`; a previous server (rollout) names it `monthlyBudget` (D209). */
const readLimits = (b: unknown): GrantLimits | undefined => {
  if (!isRecord(b)) return undefined;
  const budget = b.weeklyBudget !== undefined ? b.weeklyBudget : b.monthlyBudget;
  if (
    !isNum(b.perGrantCap) ||
    !numOrNull(budget) ||
    !numOrNull(b.used) ||
    !numOrNull(b.remaining)
  ) {
    return undefined;
  }
  return {
    perGrantCap: b.perGrantCap,
    weeklyBudget: budget as number | null,
    used: b.used as number | null,
    remaining: b.remaining as number | null,
  };
};
const readAdminMember = (b: unknown) =>
  isRecord(b) &&
  isBalance(b) &&
  isRecord(b.member) &&
  typeof b.member.id === "string" &&
  typeof b.member.active === "boolean"
    ? (b as AdminMemberPoints)
    : undefined;
const readRanking = (board: AnyRankingBoard) => (b: unknown) =>
  isRecord(b) &&
  typeof b.board === "string" &&
  (b.weekStart === null ||
    (typeof b.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.weekStart))) &&
  b.board === board &&
  Array.isArray(b.items) &&
  (b.own === null || isRecord(b.own))
    ? (b as unknown as RankingDto)
    : undefined;
const readEntry = (b: unknown) =>
  isRecord(b) && isRecord(b.entry) && typeof b.entry.id === "string" && isNum(b.entry.amount)
    ? { entry: b.entry as unknown as PointsHistoryItem }
    : undefined;

const readUnlock = (b: unknown) =>
  isRecord(b) &&
  isRecord(b.unlock) &&
  typeof b.unlock.itemId === "string" &&
  isNum(b.unlock.price) &&
  isNum(b.spend)
    ? (b as unknown as UnlockResponse)
    : undefined;
const readGift = (b: unknown) =>
  isRecord(b) &&
  isRecord(b.gift) &&
  typeof b.gift.id === "string" &&
  isNum(b.gift.amount) &&
  isNum(b.spend)
    ? (b as unknown as GiftSendResponse)
    : undefined;
const readOwned = (b: unknown) =>
  isRecord(b) && Array.isArray(b.itemIds) && b.itemIds.every((i) => typeof i === "string")
    ? (b as unknown as OwnedItemsDto)
    : undefined;

async function errorBody(res: Response): Promise<Record<string, unknown>> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    return isRecord(e) ? e : {};
  } catch {
    return {};
  }
}

const query = (before?: string, extra = "", limit = POINTS_PAGE_DEFAULT) =>
  `?${extra}limit=${limit}${before === undefined ? "" : `&before=${encodeURIComponent(before)}`}`;

/** GAM-05 state, lax: the SiLoteri rule only while it is on and cookies are on; null otherwise. */
export function readLotteryRule(b: unknown): { on: LotteryRule | null } | undefined {
  if (!isRecord(b) || typeof b.enabled !== "boolean" || typeof b.pointsOn !== "boolean") {
    return undefined;
  }
  const s = b.settings;
  if (!b.enabled || !b.pointsOn) return { on: null };
  if (!isRecord(s) || !Number.isInteger(s.ticketPrice)) return undefined;
  if (!Number.isInteger(s.intervalMinutes)) return undefined;
  const intervalMinutes = s.intervalMinutes as number;
  const twoDigitPrize =
    Number.isInteger(s.twoDigitPrize) && (s.twoDigitPrize as number) > 0
      ? (s.twoDigitPrize as number)
      : 0;
  return { on: { intervalMinutes, ticketPrice: s.ticketPrice as number, twoDigitPrize } };
}

const readBulkPreview = (b: unknown): BulkGrantPreview | undefined =>
  isRecord(b) &&
  isNum(b.recipients) &&
  (b.ownMemberId === null || typeof b.ownMemberId === "string")
    ? { recipients: b.recipients, ownMemberId: b.ownMemberId }
    : undefined;

const readBulkReport = (b: unknown): BulkGrantReport | undefined =>
  isRecord(b) &&
  isNum(b.granted) &&
  Array.isArray(b.skipped) &&
  b.skipped.every((s) => isRecord(s) && typeof s.id === "string" && typeof s.code === "string")
    ? (b as BulkGrantReport)
    : undefined;

/** Points calls for the Points tab, the Members dialogs and the gate. Every method resolves and never throws. */
export function createPointsMemberApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    read: (body: unknown) => T | undefined,
    init?: RequestInit,
  ): Promise<PointsMemberResult<T>> {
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
      const out: PointsMemberResult<never> = {
        ok: false,
        code: typeof e.code === "string" ? e.code : "internal",
        status: res.status,
      };
      if (e.limit === "per_grant") out.limit = e.limit;
      // "monthly" = the code of a previous server during rollout (D209).
      else if (e.limit === "weekly" || e.limit === "monthly") out.limit = "weekly";
      if (isNum(e.cap)) out.cap = e.cap;
      if (isNum(e.remaining) || e.remaining === null) out.remaining = e.remaining as number | null;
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

  const post = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const id = (v: string) => encodeURIComponent(v);

  return {
    settings: () => call("/api/points/settings", readSettings),
    /** The Cookie rules page reads all public keys strictly (PTS-13); the gate keeps the lax `settings()`. */
    publicSettings: () => call("/api/points/settings", readPublicSettings),
    /** PTS-13 row: the SiLoteri state (the route settles due draws first). */
    lotteryRules: () => call("/api/lottery", readLotteryRule),
    me: () => call("/api/points/me", readBalance),
    myHistory: (before?: string, limit?: number) =>
      call<PointsPage<PointsHistoryItem>>(
        `/api/points/me/history${query(before, "", limit)}`,
        readPage,
      ),
    ranking: (board: AnyRankingBoard) =>
      call(`/api/points/ranking?board=${board}`, readRanking(board)),
    limits: () => call("/api/points/limits", readLimits),
    granted: (memberId: string, before?: string) =>
      call<PointsPage<GrantedItem>>(
        `/api/points/granted${query(before, `memberId=${id(memberId)}&`)}`,
        readPage,
      ),
    adminMember: (memberId: string) =>
      call(`/api/admin/points/members/${id(memberId)}`, readAdminMember),
    /** D253: leave the member out of Top Hoa Hậu, or list them again; resolves to the stored value. */
    setEarnersHidden: (memberId: string, hidden: boolean) =>
      call(`/api/admin/points/members/${id(memberId)}/earners-hidden`, readEarnersHidden, {
        ...post({ hidden }),
        method: "PUT",
      }),
    adminHistory: (memberId: string, before?: string) =>
      call<PointsPage<PointsHistoryItem>>(
        `/api/admin/points/members/${id(memberId)}/history${query(before)}`,
        readPage,
      ),
    grant: (input: GrantInput) => call("/api/points/grants", readEntry, post(input)),
    /** PTS-15 (Admin): how many active members "all" would reach now, and the caller's own member id. */
    bulkGrantPreview: () => call("/api/points/grants/bulk", readBulkPreview),
    bulkGrant: (body: BulkGrantBody) => call("/api/points/grants/bulk", readBulkReport, post(body)),
    /** PTS-09: the request id is the ledger ref, so a re-send or double click replays the first write (201 new, 200 replay). */
    unlockItem: (itemId: string, requestId: string, expectedPrice?: number) =>
      call(
        `/api/wardrobe-items/${id(itemId)}/unlock`,
        readUnlock,
        post(expectedPrice === undefined ? { requestId } : { requestId, expectedPrice }),
      ),
    /** PTS-16: the request id is the ledger ref, so a re-send replays the first gift (201 new, 200 replay). */
    gift: (input: GiftInput) => call("/api/points/gifts", readGift, post(input)),
    ownedItems: () => call("/api/me/wardrobe-unlocks", readOwned),
    reverse: (input: ReversalInput) => call("/api/admin/points/reversals", readEntry, post(input)),
    /** PTS-04 "on opening My Portal"; the answer is ignored. */
    profileCheck: async (): Promise<void> => {
      try {
        await fetcher("/api/points/profile-check", { method: "POST" });
      } catch {
        // ignored
      }
    },
  };
}

export type PointsMemberApi = ReturnType<typeof createPointsMemberApi>;
