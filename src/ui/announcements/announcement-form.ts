import { validateAnnouncementPublish } from "@/lib/validate/announcement";
import { nextRequestId, submitOutcome } from "../points/request-id";

export type AnnouncementDraft = { title: string; versionLabel: string; body: string };
export const EMPTY_DRAFT: AnnouncementDraft = { title: "", versionLabel: "", body: "" };

export type AnnouncementField = "title" | "versionLabel" | "body";
export type FieldCode = "invalid_title" | "invalid_version_label" | "invalid_body";
export type FieldErrors = Partial<Record<AnnouncementField, FieldCode>>;

const PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";

/** Code points after CRLF to LF, NFC and trim: the same steps the server counts with (NTF-02). */
export function codePoints(s: string): number {
  return [...s.replace(/\r\n?/g, "\n").normalize("NFC").trim()].length;
}

const CODE_FIELD: Record<FieldCode, AnnouncementField> = {
  invalid_title: "title",
  invalid_version_label: "versionLabel",
  invalid_body: "body",
};

/** The field a 422 code belongs to; any other code is not a field error. */
export function fieldForCode(code: string): AnnouncementField | null {
  return Object.hasOwn(CODE_FIELD, code) ? CODE_FIELD[code as FieldCode] : null;
}

/** Runs the shared server validator once per field (the others held valid), so every failing field shows at once. */
export function fieldErrors(draft: AnnouncementDraft): FieldErrors {
  const errors: FieldErrors = {};
  const check = (field: AnnouncementField) => {
    const input = {
      requestId: PLACEHOLDER_ID,
      title: "x",
      versionLabel: null as string | null,
      body: "x",
    };
    if (field === "title") input.title = draft.title;
    else if (field === "versionLabel") input.versionLabel = draft.versionLabel;
    else input.body = draft.body;
    const r = validateAnnouncementPublish(input);
    if (!r.ok && r.code !== "invalid_request") errors[field] = r.code;
  };
  check("title");
  check("versionLabel");
  check("body");
  return errors;
}

/** The validator's trimmed value (blank version label becomes null), or null while a field is invalid. */
export function toPublishInput(draft: AnnouncementDraft, requestId: string) {
  const r = validateAnnouncementPublish({ requestId, ...draft });
  return r.ok ? r.value : null;
}

/** D168 request id for one publish; `unknown` is true after an answer that may have written. */
export type PublishIds = { id: string; unknown: boolean };

export const startIds = (gen: () => string): PublishIds => ({ id: gen(), unknown: false });

export function settleIds(
  s: PublishIds,
  r: { ok: true } | { ok: false; status: number | null },
  gen: () => string,
): PublishIds {
  const outcome = submitOutcome(r);
  return { id: nextRequestId(s.id, outcome, gen), unknown: outcome === "unknown" };
}

/** An edit after an unknown outcome mints a new id, so corrected text is never dropped by a replay. */
export const editIds = (s: PublishIds, gen: () => string): PublishIds =>
  s.unknown ? { id: gen(), unknown: false } : s;
