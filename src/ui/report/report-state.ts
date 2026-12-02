import { toRequestBody, type ReportBody, type ReportType } from "@/lib/report/contract";
import type { ReportError } from "@/lib/report/errors";
import type { TechLine } from "@/lib/report/tech-details";
import { validateReport, type ReportFieldErrors } from "@/lib/validate/report";
import type { CreateResult, UploadResult } from "./reportClient";
import { needsUpload, toItems, uploadImages, type UploadItem } from "./upload-state";

export type ReportForm = {
  type: ReportType;
  summary: string;
  details: string;
  includeTech: boolean;
};

export type ReportPhase =
  | { name: "editing"; fieldErrors?: ReportFieldErrors; error?: ReportError }
  | { name: "sending" }
  | { name: "sent"; reference: string | null }
  /** The report exists but some images did not upload. `reportId` is kept so a retry never creates it again. */
  | PartialPhase;

export type PartialPhase = {
  name: "partial";
  /** `null` when org-admin-api returned no id: nothing can be retried. */
  reportId: string | null;
  reference: string | null;
  items: UploadItem[];
};

type UploadFn = (reportId: string, file: File) => Promise<UploadResult>;

/** What the dialog calls on Send; resolves to the next phase and never rejects. */
export type SendReport = (
  form: ReportForm,
  images: readonly { key: string; file: File }[],
) => Promise<ReportPhase>;

/** What the dialog calls on "Retry failed images"; resolves to the next phase and never rejects. */
export type RetryImages = (phase: PartialPhase) => Promise<ReportPhase>;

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
  pageOrigin,
  images = [],
  create,
  upload,
}: {
  form: ReportForm;
  tech: readonly TechLine[];
  accountId: string | null;
  pageOrigin: string;
  images?: readonly { key: string; file: File }[];
  create: (body: ReportBody) => Promise<CreateResult>;
  upload?: UploadFn;
}): Promise<ReportPhase> {
  const checked = validateReport(form);
  if (!checked.ok) return { name: "editing", fieldErrors: checked.errors };
  // `account_id` is required by the API; without it (e.g. mid sign-in) nothing is sent.
  if (!accountId) return { name: "editing", error: { kind: "session" } };
  const body = toRequestBody(checked.value, form.includeTech ? tech : null, accountId, pageOrigin);
  const out = await create(body);
  if (!out.ok) return { name: "editing", error: out.error };
  // The 201 has no reference, so the dialog shows the report id.
  const { id } = out.created;
  const reference = id;
  if (images.length === 0) return { name: "sent", reference };
  if (!id || !upload) {
    const error = { kind: "unknown" } as const;
    const items = toItems(images).map((i) => ({
      ...i,
      status: { state: "not_sent", error } as const,
    }));
    return { name: "partial", reportId: null, reference, items };
  }
  return afterUpload(
    id,
    reference,
    await uploadImages({ reportId: id, items: toItems(images), upload }),
  );
}

function afterUpload(reportId: string, reference: string | null, items: UploadItem[]): ReportPhase {
  return needsUpload(items)
    ? { name: "partial", reportId, reference, items }
    : { name: "sent", reference };
}

/** Uploads only the images that did not go through. Never calls `create`. */
export async function retryImages(phase: PartialPhase, upload: UploadFn): Promise<ReportPhase> {
  if (!phase.reportId) return phase;
  return afterUpload(
    phase.reportId,
    phase.reference,
    await uploadImages({ reportId: phase.reportId, items: phase.items, upload }),
  );
}
