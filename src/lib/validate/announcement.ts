import { decodeCursor } from "@/lib/audit/cursor";
import { ANNOUNCEMENT_LIMITS, type AnnouncementHistoryQuery } from "@/lib/announcements/types";
import { isCanonicalUuid } from "./uuid";

export type AnnouncementPublishInput = {
  requestId: string;
  title: string;
  versionLabel: string | null;
  body: string;
};

export type AnnouncementPublishResult =
  | { ok: true; value: AnnouncementPublishInput }
  | {
      ok: false;
      code: "invalid_request" | "invalid_title" | "invalid_version_label" | "invalid_body";
    };

// Single-line fields: any control character, lone surrogate, line/paragraph separator or format character (bidi
// controls, ZWSP, ZWNJ, BOM, WJ) is refused; ZWJ (U+200D) and the emoji tag characters (U+E0020-U+E007F) are kept.
const REFUSED_LINE = /\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![\u200D\u{E0020}-\u{E007F}])\p{Cf}/u;
// Body: "\n" and "\t" are kept; every other control character and the same format characters are refused.
const REFUSED_BODY = /(?![\n\t])\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![\u200D\u{E0020}-\u{E007F}])\p{Cf}/u;

const prepare = (v: string): string => v.replace(/\r\n?/g, "\n").normalize("NFC").trim();
const length = (s: string): number => [...s].length;

/**
 * NTF-02 publish body: exactly `requestId`, `title`, `body` and optionally `versionLabel`. Text is trimmed and NFC
 * (CRLF/CR become LF); limits count code points after that. An absent, null or blank `versionLabel` is stored as null.
 */
export function validateAnnouncementPublish(v: unknown): AnnouncementPublishResult {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    return { ok: false, code: "invalid_request" };
  }
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  const allowed = ["requestId", "title", "body", "versionLabel"];
  if (keys.some((k) => !allowed.includes(k))) return { ok: false, code: "invalid_request" };
  if (!keys.includes("requestId") || !keys.includes("title") || !keys.includes("body")) {
    return { ok: false, code: "invalid_request" };
  }
  if (!isCanonicalUuid(o.requestId)) return { ok: false, code: "invalid_request" };
  if (typeof o.title !== "string" || typeof o.body !== "string") {
    return { ok: false, code: "invalid_request" };
  }
  if (
    o.versionLabel !== undefined &&
    o.versionLabel !== null &&
    typeof o.versionLabel !== "string"
  ) {
    return { ok: false, code: "invalid_request" };
  }

  const title = prepare(o.title);
  const n = length(title);
  if (n === 0 || n > ANNOUNCEMENT_LIMITS.titleMax || REFUSED_LINE.test(title)) {
    return { ok: false, code: "invalid_title" };
  }

  let versionLabel: string | null = null;
  if (typeof o.versionLabel === "string") {
    const label = prepare(o.versionLabel);
    if (label !== "") {
      if (length(label) > ANNOUNCEMENT_LIMITS.versionLabelMax || REFUSED_LINE.test(label)) {
        return { ok: false, code: "invalid_version_label" };
      }
      versionLabel = label;
    }
  }

  const body = prepare(o.body);
  const bn = length(body);
  if (bn === 0 || bn > ANNOUNCEMENT_LIMITS.bodyMax || REFUSED_BODY.test(body)) {
    return { ok: false, code: "invalid_body" };
  }
  return { ok: true, value: { requestId: o.requestId, title, versionLabel, body } };
}

const LIMIT_RE = /^[1-9]\d{0,2}$/;

/** GET /api/announcements query: `limit` (1-50, default 20) and `cursor`; a repeated or malformed param is refused. */
export function parseAnnouncementHistoryQuery(
  params: URLSearchParams,
): { ok: true; value: AnnouncementHistoryQuery } | { ok: false; field: "limit" | "cursor" } {
  const get = (k: string): string | undefined | "dup" => {
    const all = params.getAll(k);
    if (all.length > 1) return "dup";
    return all[0] === "" ? undefined : all[0];
  };
  const value: AnnouncementHistoryQuery = { limit: ANNOUNCEMENT_LIMITS.historyDefaultLimit };
  const limit = get("limit");
  if (limit === "dup" || (limit !== undefined && !LIMIT_RE.test(limit))) {
    return { ok: false, field: "limit" };
  }
  if (limit !== undefined) {
    const n = Number(limit);
    if (n > ANNOUNCEMENT_LIMITS.historyMaxLimit) return { ok: false, field: "limit" };
    value.limit = n;
  }
  const cursor = get("cursor");
  if (cursor === "dup") return { ok: false, field: "cursor" };
  if (cursor !== undefined) {
    const c = decodeCursor(cursor);
    if (c === null) return { ok: false, field: "cursor" };
    value.cursor = c;
  }
  return { ok: true, value };
}
