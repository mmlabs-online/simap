import { MENTIONABLE_LIMITS } from "@/lib/chat/mentions";
import { CHAT_LIMITS } from "@/lib/chat/rate";

export type ChatListQuery = {
  limit: number;
  after?: string;
  before?: string;
  deletedAfter?: string;
};
export type ChatListQueryResult = { ok: true; value: ChatListQuery } | { ok: false; field: string };

const ID_RE = /^[1-9][0-9]{0,18}$/;
const SEQ_RE = /^(0|[1-9][0-9]{0,18})$/;
const LIMIT_RE = /^[1-9][0-9]{0,2}$/;
const MAX_ID = 9223372036854775807n;

/** A message id as sent in JSON and query strings: a positive decimal string within bigint range. */
export const isMessageId = (v: string): boolean => ID_RE.test(v) && BigInt(v) <= MAX_ID;

export function parseChatListQuery(params: URLSearchParams): ChatListQueryResult {
  /** undefined = absent (or blank); "dup" = repeated param. */
  const get = (k: string): string | undefined | "dup" => {
    const all = params.getAll(k);
    if (all.length > 1) return "dup";
    return all[0] === "" ? undefined : all[0];
  };
  const value: ChatListQuery = { limit: CHAT_LIMITS.pageSize };

  const limit = get("limit");
  if (limit === "dup" || (limit !== undefined && !LIMIT_RE.test(limit))) {
    return { ok: false, field: "limit" };
  }
  if (limit !== undefined) {
    const n = Number(limit);
    if (n > CHAT_LIMITS.pageSize) return { ok: false, field: "limit" };
    value.limit = n;
  }

  for (const k of ["after", "before"] as const) {
    const v = get(k);
    if (v === "dup" || (v !== undefined && !isMessageId(v))) return { ok: false, field: k };
    if (v !== undefined) value[k] = v;
  }
  if (value.after !== undefined && value.before !== undefined)
    return { ok: false, field: "before" };
  const da = get("deletedAfter");
  if (da === "dup" || (da !== undefined && !(SEQ_RE.test(da) && BigInt(da) <= MAX_ID))) {
    return { ok: false, field: "deletedAfter" };
  }
  if (da !== undefined) value.deletedAfter = da;
  return { ok: true, value };
}

/** `q` of GET /api/chat/mentionable: absent or blank = "" (all); NFC, trimmed, at most 50 code points; repeated = refused. */
export function parseMentionableQuery(
  params: URLSearchParams,
): { ok: true; value: string } | { ok: false; field: "q" } {
  const all = params.getAll("q");
  if (all.length > 1) return { ok: false, field: "q" };
  const q = (all[0] ?? "").normalize("NFC").trim();
  if ([...q].length > MENTIONABLE_LIMITS.maxQuery) return { ok: false, field: "q" };
  return { ok: true, value: q };
}
