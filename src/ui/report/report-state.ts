import { toRequestBody, type ReportBody, type ReportType } from "@/lib/report/contract";
import type { ReportError } from "@/lib/report/errors";
import type { TechLine } from "@/lib/report/tech-details";
import { validateReport, type ReportFieldErrors } from "@/lib/validate/report";
import type { CreateResult } from "./reportClient";

export type ReportForm = {
  type: ReportType;
  summary: string;
  details: string;
  includeTech: boolean;
};

export type ReportPhase =
  | { name: "editing"; fieldErrors?: ReportFieldErrors; error?: ReportError }
  | { name: "sending" }
  | { name: "sent"; reference: string | null };

/** What the dialog calls on Send; resolves to the next phase and never rejects. */
export type SendReport = (form: ReportForm) => Promise<ReportPhase>;

export const INITIAL_FORM: ReportForm = {
  type: "broken",
  summary: "",
  details: "",
  includeTech: true,
};

/**
 * Validate, build the body, call `create` once, and return the next phase. The form is never changed here, so every
 * failure keeps the text; after `sent` the caller shows no Send button, so a report is never created twice.
 */
export async function submitReport({
  form,
  tech,
  accountId,
  create,
}: {
  form: ReportForm;
  tech: readonly TechLine[];
  accountId: string | null;
  create: (body: ReportBody) => Promise<CreateResult>;
}): Promise<ReportPhase> {
  const checked = validateReport(form);
  if (!checked.ok) return { name: "editing", fieldErrors: checked.errors };
  const body = toRequestBody(checked.value, form.includeTech ? tech : null, accountId);
  const out = await create(body);
  if (!out.ok) return { name: "editing", error: out.error };
  return { name: "sent", reference: out.created.reference ?? out.created.id };
}
