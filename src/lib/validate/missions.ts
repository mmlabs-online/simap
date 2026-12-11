import {
  DECIDE_MAX_IDS,
  MISSION_DESCRIPTION_MAX,
  MISSION_LINK_MAX,
  MISSION_MAX_CLAIMANTS_MAX,
  MISSION_TITLE_MAX,
  type DecideBody,
  type MissionCreateBody,
  type MissionEditBody,
  type MissionField,
} from "@/lib/points/missions";
import { pointsReason } from "@/lib/validate/points";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { POINTS_VALUE_MAX, POINTS_VALUE_MIN } from "@/lib/points/settings";

/** body = wrong shape or type (400); points = reward out of range (422); mission = a field out of range (422). */
export type MissionValidation<T> =
  | { ok: true; value: T }
  | { ok: false; kind: "body" | "points" }
  | { ok: false; kind: "mission"; field: MissionField };

const CONTROL = /\p{Cc}|\p{Cf}/u;
const LINK_BAD = /\s|\p{Cc}|\p{Cf}/u;
const KEYS = ["title", "description", "link", "rewardPoints", "maxClaimants", "dueDate"] as const;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const body = { ok: false, kind: "body" } as const;
const bad = (field: MissionField) => ({ ok: false, kind: "mission", field }) as const;

const title = (v: string): string | null => {
  const s = v.normalize("NFC").trim();
  const n = [...s].length;
  return n < 1 || n > MISSION_TITLE_MAX || CONTROL.test(s) ? null : s;
};

const description = (v: string): string | null => {
  const s = v.replace(/\r\n/g, "\n").normalize("NFC").trim();
  if ([...s].length > MISSION_DESCRIPTION_MAX) return null;
  for (const ch of s) if (ch !== "\n" && ch !== "\t" && CONTROL.test(ch)) return null;
  return s;
};

/**
 * `https` only, kept as typed. The scheme must already be lowercase (the DB check is case-sensitive), no whitespace,
 * no userinfo, a host, and at most 2,048 characters (the DB check).
 */
function link(v: string): string | null {
  if (v.length > MISSION_LINK_MAX || !v.startsWith("https://") || LINK_BAD.test(v)) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.hostname === "") {
    return null;
  }
  return v;
}

function dueDate(v: string, today: string): string | null {
  const m = DATE_RE.exec(v);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.toISOString().slice(0, 10) !== v) return null;
  return v >= today ? v : null;
}

function fields(o: Record<string, unknown>, today: string): MissionValidation<MissionEditBody> {
  const out: MissionEditBody = {};
  for (const k of Object.keys(o)) if (!(KEYS as readonly string[]).includes(k)) return body;
  if (Object.hasOwn(o, "title")) {
    if (typeof o.title !== "string") return body;
    const t = title(o.title);
    if (t === null) return bad("title");
    out.title = t;
  }
  if (Object.hasOwn(o, "description")) {
    if (typeof o.description !== "string") return body;
    const d = description(o.description);
    if (d === null) return bad("description");
    out.description = d;
  }
  if (Object.hasOwn(o, "link")) {
    if (o.link === null || o.link === "") out.link = null;
    else if (typeof o.link !== "string") return body;
    else {
      const l = link(o.link);
      if (l === null) return bad("link");
      out.link = l;
    }
  }
  if (Object.hasOwn(o, "rewardPoints")) {
    const r = o.rewardPoints;
    if (typeof r !== "number") return body;
    if (!Number.isInteger(r) || r < POINTS_VALUE_MIN || r > POINTS_VALUE_MAX) {
      return { ok: false, kind: "points" };
    }
    out.rewardPoints = r;
  }
  if (Object.hasOwn(o, "maxClaimants")) {
    const m = o.maxClaimants;
    if (m === null) out.maxClaimants = null;
    else if (typeof m !== "number") return body;
    else if (!Number.isInteger(m) || m < 1 || m > MISSION_MAX_CLAIMANTS_MAX) {
      return bad("maxClaimants");
    } else out.maxClaimants = m;
  }
  if (Object.hasOwn(o, "dueDate")) {
    if (o.dueDate === null) out.dueDate = null;
    else if (typeof o.dueDate !== "string") return body;
    else {
      const d = dueDate(o.dueDate, today);
      if (d === null) return bad("dueDate");
      out.dueDate = d;
    }
  }
  return { ok: true, value: out };
}

/** PTS-06 create. `today` is the UTC+7 work date of the request. */
export function validateMissionCreate(
  raw: unknown,
  today: string,
): MissionValidation<MissionCreateBody> {
  if (!isRecord(raw) || typeof raw.title !== "string" || !Object.hasOwn(raw, "rewardPoints")) {
    return body;
  }
  const r = fields(raw, today);
  if (!r.ok) return r;
  return { ok: true, value: r.value as MissionCreateBody };
}

/** PTS-06 edit: at least one key; title, description and rewardPoints are not nullable. */
export function validateMissionEdit(
  raw: unknown,
  today: string,
): MissionValidation<MissionEditBody> {
  if (!isRecord(raw) || Object.keys(raw).length === 0) return body;
  return fields(raw, today);
}

/** body = wrong shape (400); count = 0 or too many ids (422 `invalid_request`); reason = bad note (422 `invalid_reason`). */
export type DecideValidation =
  | { ok: true; value: DecideBody & { note: string | null } }
  | { ok: false; kind: "body" | "count" | "reason" };

/** PTS-06 bulk decide: ids are counted before the dedupe, then kept in first-seen order. */
export function validateDecideBody(raw: unknown): DecideValidation {
  if (!isRecord(raw)) return { ok: false, kind: "body" };
  if (Object.keys(raw).some((k) => k !== "decision" && k !== "claimIds" && k !== "note")) {
    return { ok: false, kind: "body" };
  }
  if (raw.decision !== "approve" && raw.decision !== "reject") return { ok: false, kind: "body" };
  const ids = raw.claimIds;
  if (!Array.isArray(ids) || !ids.every((i) => typeof i === "string" && isCanonicalUuid(i))) {
    return { ok: false, kind: "body" };
  }
  if (ids.length < 1 || ids.length > DECIDE_MAX_IDS) return { ok: false, kind: "count" };
  let note: string | null = null;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== "string") return { ok: false, kind: "body" };
    if (raw.note.trim() !== "") {
      note = pointsReason(raw.note);
      if (note === null) return { ok: false, kind: "reason" };
    }
  }
  return {
    ok: true,
    value: { decision: raw.decision, claimIds: [...new Set(ids as string[])], note },
  };
}
