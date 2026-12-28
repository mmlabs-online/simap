import { EVENT_RANKING_BOARDS, RANKING_BOARDS, type AnyRankingBoard } from "@/lib/points/ranking";
import {
  CHECKIN_RULE_KEYS,
  CUTOFF_STEP_MINUTES,
  LEGACY_BUDGET_KEY,
  LIMIT_KEYS,
  LIMIT_MIN,
  MUSIC_PRICE_KEYS,
  MUSIC_PRICE_MAX,
  MUSIC_PRICE_MIN,
  POINTS_SETTINGS_COLUMNS,
  POINTS_VALUE_MAX,
  POINTS_VALUE_MIN,
  SETTINGS_INT_MAX,
  type PointsSettings,
} from "@/lib/points/settings";
import { BULK_GRANT_MAX_IDS } from "@/lib/points/bulk-grant";
import { POINTS_PAGE_DEFAULT, POINTS_PAGE_MAX } from "@/lib/points/history";
import { GIFT_AMOUNT_MAX, GIFT_MESSAGE_MAX } from "@/lib/points/gifts";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { WARDROBE_LIMITS } from "@/lib/wardrobe/types";

export type PointsField = "body" | "points" | "reason";
type Result<T> = { ok: true; value: T } | { ok: false; field: PointsField };

const REASON_MAX = 200;
const CONTROL = /\p{Cc}|\p{Cf}/u;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const hasExactKeys = (o: Record<string, unknown>, keys: readonly string[]) => {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(o, k));
};

/** PTS-03: NFC, trimmed, one line, 1-200 code points. Null when invalid. */
export function pointsReason(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFC").trim();
  const n = [...s].length;
  if (n < 1 || n > REASON_MAX || CONTROL.test(s)) return null;
  return s;
}

const BOOLEAN_FIELDS = new Set([
  "enabled",
  "checkinOn",
  "checkinEarlyOn",
  "deviceReturnOnTimeOn",
  "profileCompleteOn",
  "eventRankingOn",
]);
const POINTS_VALUE_KEYS = [
  "checkinPoints",
  "checkinEarlyPoints",
  "deviceReturnOnTimePoints",
  "profileCompletePoints",
  "kudosPoints",
];

const inRange = (n: number, min: number, max: number) =>
  Number.isInteger(n) && n >= min && n <= max;

/** A settings PUT: the two check-in rule keys (SIM-191), the three music price keys (SIM-197) and `eventRankingOn` (SIM-268) may be absent, then the stored values are kept. */
type OptionalKey =
  | "checkinOn"
  | "checkinPoints"
  | "eventRankingOn"
  | (typeof MUSIC_PRICE_KEYS)[number];
export type PointsSettingsPut = Omit<PointsSettings, OptionalKey> &
  Partial<Pick<PointsSettings, OptionalKey>>;

/** PTS-02 (D209): the 14 legacy keys (with exactly one of `managerWeeklyBudget` or the deprecated `managerMonthlyBudget`), plus the check-in pair and/or the price trio (14, 16, 17 or 19 keys), plus an optional `eventRankingOn`, strict. Wrong shape or type = body (400); out of range or cross-field = points (422). */
export function validatePointsSettingsPut(input: unknown): Result<PointsSettingsPut> {
  if (!isRecord(input)) return { ok: false, field: "body" };
  let body = input;
  if (Object.hasOwn(input, LEGACY_BUDGET_KEY) && !Object.hasOwn(input, "managerWeeklyBudget")) {
    const { [LEGACY_BUDGET_KEY]: legacy, ...rest } = input;
    body = { ...rest, managerWeeklyBudget: legacy };
  }
  const all = Object.keys(POINTS_SETTINGS_COLUMNS);
  const base = all.filter(
    (k) =>
      !(CHECKIN_RULE_KEYS as readonly string[]).includes(k) &&
      !(MUSIC_PRICE_KEYS as readonly string[]).includes(k) &&
      k !== "eventRankingOn",
  );
  const shapes = [
    [],
    [...CHECKIN_RULE_KEYS],
    [...MUSIC_PRICE_KEYS],
    [...CHECKIN_RULE_KEYS, ...MUSIC_PRICE_KEYS],
  ];
  const { eventRankingOn: _event, ...shaped } = body;
  if (!shapes.some((extra) => hasExactKeys(shaped, [...base, ...extra]))) {
    return { ok: false, field: "body" };
  }
  for (const [k, v] of Object.entries(body)) {
    if (BOOLEAN_FIELDS.has(k) ? typeof v !== "boolean" : typeof v !== "number") {
      return { ok: false, field: "body" };
    }
  }
  const s = body as unknown as PointsSettings;
  const bad = (): Result<PointsSettingsPut> => ({ ok: false, field: "points" });
  for (const k of POINTS_VALUE_KEYS) {
    if (!Object.hasOwn(body, k)) continue;
    if (!inRange(s[k as keyof PointsSettings] as number, POINTS_VALUE_MIN, POINTS_VALUE_MAX)) {
      return bad();
    }
  }
  for (const k of MUSIC_PRICE_KEYS) {
    if (Object.hasOwn(body, k) && !inRange(s[k], MUSIC_PRICE_MIN, MUSIC_PRICE_MAX)) return bad();
  }
  if (
    !inRange(s.checkinCutoffMinutes, 0, 24 * 60 - CUTOFF_STEP_MINUTES) ||
    s.checkinCutoffMinutes % CUTOFF_STEP_MINUTES !== 0
  ) {
    return bad();
  }
  for (const k of LIMIT_KEYS) if (!inRange(s[k], LIMIT_MIN[k], SETTINGS_INT_MAX)) return bad();
  if (s.managerGrantCap > s.adminGrantCap) return bad();
  if (s.managerWeeklyBudget !== 0 && s.managerGrantCap > s.managerWeeklyBudget) return bad();
  const out = {} as Record<string, unknown>;
  for (const k of all) if (Object.hasOwn(body, k)) out[k] = body[k];
  return { ok: true, value: out as PointsSettingsPut };
}

export type GrantInput = { memberId: string; amount: number; reason: string; requestId: string };

export function validateGrantBody(body: unknown): Result<GrantInput> {
  if (!isRecord(body) || !hasExactKeys(body, ["memberId", "amount", "reason", "requestId"])) {
    return { ok: false, field: "body" };
  }
  if (!isCanonicalUuid(body.memberId) || !isCanonicalUuid(body.requestId)) {
    return { ok: false, field: "body" };
  }
  if (typeof body.amount !== "number" || typeof body.reason !== "string") {
    return { ok: false, field: "body" };
  }
  if (!Number.isSafeInteger(body.amount) || body.amount <= 0) return { ok: false, field: "points" };
  const reason = pointsReason(body.reason);
  if (reason === null) return { ok: false, field: "reason" };
  return {
    ok: true,
    value: { memberId: body.memberId, amount: body.amount, reason, requestId: body.requestId },
  };
}

export type BulkGrantInput = {
  target: { kind: "ids"; memberIds: string[] } | { kind: "all" };
  amount: number;
  reason: string;
  requestId: string;
};
export type BulkGrantInvalid =
  | { ok: false; status: 400; code: "invalid_request" }
  | {
      ok: false;
      status: 422;
      code: "bulk_empty" | "bulk_too_many" | "invalid_points" | "invalid_reason";
    };

/**
 * PTS-15: exactly `{memberIds, amount, reason, requestId}` or `{all: true, amount, reason, requestId}`. Ids are counted
 * before the dedupe (DEV-14): 0 is `bulk_empty`, over 1,000 is `bulk_too_many`.
 */
export function validateBulkGrantBody(
  body: unknown,
): { ok: true; value: BulkGrantInput } | BulkGrantInvalid {
  const bad = { ok: false, status: 400, code: "invalid_request" } as const;
  if (!isRecord(body)) return bad;
  const rest = ["amount", "reason", "requestId"];
  const selector = Object.hasOwn(body, "all") ? "all" : "memberIds";
  if (!hasExactKeys(body, [selector, ...rest])) return bad;
  if (!isCanonicalUuid(body.requestId)) return bad;
  if (typeof body.amount !== "number" || typeof body.reason !== "string") return bad;
  let target: BulkGrantInput["target"];
  if (selector === "all") {
    if (body.all !== true) return bad;
    target = { kind: "all" };
  } else {
    const ids = body.memberIds;
    if (!Array.isArray(ids) || !ids.every((v) => isCanonicalUuid(v))) return bad;
    if (ids.length === 0) return { ok: false, status: 422, code: "bulk_empty" };
    if (ids.length > BULK_GRANT_MAX_IDS) return { ok: false, status: 422, code: "bulk_too_many" };
    target = { kind: "ids", memberIds: [...new Set(ids as string[])] };
  }
  if (!Number.isSafeInteger(body.amount) || body.amount <= 0) {
    return { ok: false, status: 422, code: "invalid_points" };
  }
  const reason = pointsReason(body.reason);
  if (reason === null) return { ok: false, status: 422, code: "invalid_reason" };
  return { ok: true, value: { target, amount: body.amount, reason, requestId: body.requestId } };
}

export type KudosInput = { memberId: string; reason: string; requestId: string };

/** PTS-07: the recipient, the reason and the browser request id (= the kudos id, D168). The amount is never sent. */
export function validateKudosBody(body: unknown): Result<KudosInput> {
  if (!isRecord(body) || !hasExactKeys(body, ["memberId", "reason", "requestId"])) {
    return { ok: false, field: "body" };
  }
  if (!isCanonicalUuid(body.memberId) || !isCanonicalUuid(body.requestId)) {
    return { ok: false, field: "body" };
  }
  if (typeof body.reason !== "string") return { ok: false, field: "body" };
  const reason = pointsReason(body.reason);
  if (reason === null) return { ok: false, field: "reason" };
  return { ok: true, value: { memberId: body.memberId, reason, requestId: body.requestId } };
}

export type GiftInput = {
  memberId: string;
  amount: number;
  requestId: string;
  message: string | null;
};
export type GiftField = "body" | "amount" | "message";

/** PTS-16: NFC, trimmed, one line, 0-200 code points; empty is no message. `undefined` when invalid. */
export function giftMessage(v: unknown): string | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return undefined;
  const s = v.normalize("NFC").trim();
  if (s === "") return null;
  if ([...s].length > GIFT_MESSAGE_MAX || CONTROL.test(s)) return undefined;
  return s;
}

/** PTS-16: the recipient, a whole positive amount, the browser request id (= the gift id, D168), an optional message. */
export function validateGiftBody(
  body: unknown,
): { ok: true; value: GiftInput } | { ok: false; field: GiftField } {
  if (!isRecord(body)) return { ok: false, field: "body" };
  const keys =
    "message" in body
      ? ["memberId", "amount", "requestId", "message"]
      : ["memberId", "amount", "requestId"];
  if (!hasExactKeys(body, keys)) return { ok: false, field: "body" };
  if (!isCanonicalUuid(body.memberId) || !isCanonicalUuid(body.requestId)) {
    return { ok: false, field: "body" };
  }
  if (typeof body.amount !== "number") return { ok: false, field: "body" };
  if (!Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > GIFT_AMOUNT_MAX) {
    return { ok: false, field: "amount" };
  }
  if ("message" in body && body.message !== null && typeof body.message !== "string") {
    return { ok: false, field: "body" };
  }
  const message = giftMessage(body.message);
  if (message === undefined) return { ok: false, field: "message" };
  return {
    ok: true,
    value: { memberId: body.memberId, amount: body.amount, requestId: body.requestId, message },
  };
}

export type UnlockInput = { requestId: string; expectedPrice: number | null };

/**
 * PTS-09: the browser request id of one Unlock click (D168); the item is in the path. The optional `expectedPrice`
 * is the price the member saw (whole number 1..10,000); the server only compares it, it never sets the price.
 */
export function validateUnlockBody(body: unknown): Result<UnlockInput> {
  if (!isRecord(body)) return { ok: false, field: "body" };
  const keys = "expectedPrice" in body ? ["requestId", "expectedPrice"] : ["requestId"];
  if (!hasExactKeys(body, keys)) return { ok: false, field: "body" };
  if (!isCanonicalUuid(body.requestId)) return { ok: false, field: "body" };
  let expectedPrice: number | null = null;
  if ("expectedPrice" in body) {
    const p = body.expectedPrice;
    if (
      typeof p !== "number" ||
      !Number.isInteger(p) ||
      p < WARDROBE_LIMITS.priceMin ||
      p > WARDROBE_LIMITS.priceMax
    ) {
      return { ok: false, field: "body" };
    }
    expectedPrice = p;
  }
  return { ok: true, value: { requestId: body.requestId, expectedPrice } };
}

export type ReversalInput = { ledgerId: string; reason: string; requestId: string };

export function validateReversalBody(body: unknown): Result<ReversalInput> {
  if (!isRecord(body) || !hasExactKeys(body, ["ledgerId", "reason", "requestId"])) {
    return { ok: false, field: "body" };
  }
  if (!isCanonicalUuid(body.ledgerId) || !isCanonicalUuid(body.requestId)) {
    return { ok: false, field: "body" };
  }
  if (typeof body.reason !== "string") return { ok: false, field: "body" };
  const reason = pointsReason(body.reason);
  if (reason === null) return { ok: false, field: "reason" };
  return { ok: true, value: { ledgerId: body.ledgerId, reason, requestId: body.requestId } };
}

/** D253: exactly `{ hidden: boolean }`. */
export function validateEarnersHiddenBody(body: unknown): Result<boolean> {
  if (!isRecord(body) || !hasExactKeys(body, ["hidden"]) || typeof body.hidden !== "boolean") {
    return { ok: false, field: "body" };
  }
  return { ok: true, value: body.hidden };
}

/** A body that is exactly one canonical uuid under `key`. */
function uuidBody(body: unknown, key: string): Result<string> {
  if (!isRecord(body) || !hasExactKeys(body, [key]) || !isCanonicalUuid(body[key])) {
    return { ok: false, field: "body" };
  }
  return { ok: true, value: body[key] as string };
}

/** D242: `{ requestId }`; the request id becomes the hold id. */
export const validateEventHoldBody = (body: unknown): Result<string> => uuidBody(body, "requestId");

/** D242: `{ holdId }`. */
export const validateEventReturnBody = (body: unknown): Result<string> => uuidBody(body, "holdId");

const LIMIT_RE = /^[1-9][0-9]?$/;

export type PointsListQuery = { limit: number; before: string | null; memberId: string | null };
export type PointsListQueryResult =
  | { ok: true; value: PointsListQuery }
  | { ok: false; field: "limit" | "before" | "memberId" };

/** `before` is the id of the last item of the previous page. `memberId` is read only when `opts.memberId` is set. */
export function validatePointsListQuery(
  params: URLSearchParams,
  opts: { memberId?: boolean } = {},
): PointsListQueryResult {
  const one = (name: string): string | null | undefined => {
    const all = params.getAll(name);
    if (all.length > 1) return undefined;
    return all[0] === undefined || all[0] === "" ? null : all[0];
  };
  const l = one("limit");
  let limit: number = POINTS_PAGE_DEFAULT;
  if (l === undefined) return { ok: false, field: "limit" };
  if (l !== null) {
    if (!LIMIT_RE.test(l)) return { ok: false, field: "limit" };
    limit = Number(l);
    if (limit > POINTS_PAGE_MAX) return { ok: false, field: "limit" };
  }
  const b = one("before");
  if (b === undefined || (b !== null && !isCanonicalUuid(b))) return { ok: false, field: "before" };
  let memberId: string | null = null;
  if (opts.memberId) {
    const m = one("memberId");
    if (m === undefined || (m !== null && !isCanonicalUuid(m))) {
      return { ok: false, field: "memberId" };
    }
    memberId = m;
  }
  return { ok: true, value: { limit, before: b, memberId } };
}

export type RankingQueryResult =
  | { ok: true; value: AnyRankingBoard }
  | { ok: false; field: "board" };

/** Exactly one `board` from `RANKING_BOARDS` or `EVENT_RANKING_BOARDS`, no default; absent, empty, repeated or other values fail (D226, D241). */
export function validateRankingQuery(params: URLSearchParams): RankingQueryResult {
  const all = params.getAll("board");
  const v = all.length === 1 ? all[0] : "";
  const board = [...RANKING_BOARDS, ...EVENT_RANKING_BOARDS].find((b) => b === v);
  return board ? { ok: true, value: board } : { ok: false, field: "board" };
}
