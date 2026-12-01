"use client";

import { useEffect, useRef, useState } from "react";
import { IMAGE_LIMITS, REPORT_LIMITS, REPORT_TYPES } from "@/lib/report/contract";
import type { ReportError, UploadError } from "@/lib/report/errors";
import { formatBytes } from "@/lib/report/images";
import type { TechLine } from "@/lib/report/tech-details";
import type { ReportFieldError } from "@/lib/validate/report";
import {
  DialogCheckbox,
  DialogField,
  DialogSelect,
  DialogTextarea,
  EntityFormDialog,
} from "../EntityFormDialog";
import { reportCopy } from "../copy/report";
import { addImages, removeImage, revokeAll, type ImageRow, type RefusedImage } from "./image-list";
import {
  INITIAL_FORM,
  type PartialPhase,
  type ReportForm,
  type ReportPhase,
  type RetryImages,
  type SendReport,
} from "./report-state";
import type { UploadItem } from "./upload-state";

const errorText = (e: ReportError): string =>
  e.kind === "rate_limited"
    ? reportCopy.errors.rate_limited(e.retryAfterSeconds)
    : reportCopy.errors[e.kind];

const fieldErrorText = (code: ReportFieldError): string => {
  switch (code) {
    case "summary_too_long":
      return reportCopy.fieldErrors.summary_too_long(REPORT_LIMITS.summaryMax);
    case "details_too_long":
      return reportCopy.fieldErrors.details_too_long(REPORT_LIMITS.detailsMax);
    default:
      return reportCopy.fieldErrors[code];
  }
};

/** The file name beside a thumbnail already names it, so the image is decorative. */
const DECORATIVE_ALT = "";

const itemError = (i: UploadItem): UploadError | null =>
  i.status.state === "failed" || i.status.state === "not_sent" ? i.status.error : null;

/** The one summary line of a partial phase: the most specific reason among the images that did not go through. */
export function partialMessage(items: readonly UploadItem[]): string {
  const errors = items.map(itemError).filter((e): e is UploadError => e !== null);
  const rate = errors.find((e) => e.kind === "rate_limited");
  if (rate) return reportCopy.images.rateLimited(rate.retryAfterSeconds);
  if (errors.some((e) => e.kind === "window_closed")) return reportCopy.images.windowClosed;
  if (errors.some((e) => e.kind === "session")) return reportCopy.images.session;
  return reportCopy.images.partial;
}

const statusText = (i: UploadItem): string =>
  i.status.state === "failed"
    ? reportCopy.images.status.failed[i.status.error.kind]
    : reportCopy.images.status[i.status.state];

/** Retry only makes sense for a known report id and an image that is not blocked by a closed window. */
const canRetry = (p: PartialPhase): boolean =>
  p.reportId !== null &&
  p.items.some((i) => itemError(i) && itemError(i)?.kind !== "window_closed");

const points = (s: string) => Array.from(s).length;

/** The report form. Local form state; sending is delegated to `onSend`, which returns the next phase. */
export function ReportDialog({
  open,
  tech,
  onSend,
  onRetry,
  onClose,
  initial,
}: {
  open: boolean;
  /** The technical details snapshot taken when the dialog opened; the preview shows exactly these lines. */
  tech: readonly TechLine[];
  onSend: SendReport;
  onRetry?: RetryImages;
  onClose: () => void;
  /** Starting state, for tests. */
  initial?: { form?: ReportForm; phase?: ReportPhase };
}) {
  const [form, setForm] = useState<ReportForm>(initial?.form ?? INITIAL_FORM);
  const [phase, setPhase] = useState<ReportPhase>(initial?.phase ?? { name: "editing" });
  const [images, setImages] = useState<ImageRow[]>([]);
  const [refused, setRefused] = useState<RefusedImage[]>([]);
  const [retrying, setRetrying] = useState(false);
  const busy = useRef(false);
  const keySeq = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<ImageRow[]>([]);
  imagesRef.current = images;
  const summaryRef = useRef<HTMLInputElement>(null);

  // Object URLs live as long as the dialog; closing unmounts it, so every one is revoked here.
  useEffect(() => () => revokeAll(imagesRef.current, (u) => URL.revokeObjectURL(u)), []);

  const sending = phase.name === "sending" || retrying;
  const partial = phase.name === "partial" ? phase : null;
  const reference = phase.name === "sent" || phase.name === "partial" ? phase.reference : null;
  const retryable = partial !== null && canRetry(partial) && onRetry !== undefined;
  const sent = phase.name === "sent" || (partial !== null && !retryable);
  const fieldErrors = phase.name === "editing" ? (phase.fieldErrors ?? {}) : {};
  const error = phase.name === "editing" && phase.error ? errorText(phase.error) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current || sent) return;
    busy.current = true;
    setPhase({ name: "sending" });
    try {
      setPhase(await onSend(form, images));
    } catch {
      setPhase({ name: "editing", error: { kind: "unknown" } });
    } finally {
      busy.current = false;
    }
  };

  const retry = async () => {
    if (busy.current || !partial || !onRetry) return;
    busy.current = true;
    setRetrying(true);
    try {
      setPhase(await onRetry(partial));
    } catch {
      // The partial phase stays as it was; the buttons are usable again.
    } finally {
      setRetrying(false);
      busy.current = false;
    }
  };

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const next = addImages(
      images,
      picked,
      (f) => URL.createObjectURL(f),
      () => `img-${keySeq.current++}`,
    );
    setImages(next.list);
    setRefused(next.refused);
  };

  const remove = (key: string) =>
    setImages((list) => removeImage(list, key, (u) => URL.revokeObjectURL(u)));

  const set = <K extends keyof ReportForm>(key: K, value: ReportForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const ids = { summary: "report-summary-error", details: "report-details-error" };

  return (
    <EntityFormDialog
      open={open}
      title={reportCopy.title}
      subtitle={phase.name === "sent" || partial ? undefined : reportCopy.subtitle}
      submitLabel={sent ? reportCopy.done : retryable ? reportCopy.images.retry : reportCopy.send}
      submittingLabel={retrying ? reportCopy.images.retrying : reportCopy.sending}
      cancelLabel={retryable ? reportCopy.done : undefined}
      submitting={sending}
      dismissible={!sending}
      showCancel={!sent}
      scrollable
      initialFocusRef={summaryRef}
      error={error}
      onClose={onClose}
      onSubmit={(e) => {
        if (sent) {
          e.preventDefault();
          onClose();
        } else if (partial) {
          e.preventDefault();
          void retry();
        } else void submit(e);
      }}
    >
      {phase.name === "sent" || partial ? (
        <div className="flex flex-col gap-2 py-2">
          <p className="text-label text-text-primary">{reportCopy.success}</p>
          {reference && (
            <p className="text-label text-text-secondary">
              {reportCopy.reference}:{" "}
              <span className="select-all font-mono text-text-primary">{reference}</span>
            </p>
          )}
          {partial && (
            <>
              <p role="status" className="text-label text-text-primary">
                {partialMessage(partial.items)}
              </p>
              <ul className="flex flex-col gap-1">
                {partial.items.map((i) => (
                  <li key={i.key} className="flex min-w-0 items-center gap-2 text-label">
                    <span className="min-w-0 flex-1 truncate text-text-primary">{i.file.name}</span>
                    <span className="shrink-0 text-text-secondary">{statusText(i)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : (
        <>
          <DialogSelect
            label={reportCopy.fields.type}
            icon="category"
            value={form.type}
            disabled={sending}
            onChange={(e) => set("type", e.target.value as ReportForm["type"])}
          >
            {REPORT_TYPES.map((t) => (
              <option key={t} value={t}>
                {reportCopy.types[t]}
              </option>
            ))}
          </DialogSelect>

          <div className="flex flex-col gap-1">
            <DialogField
              label={reportCopy.fields.summary}
              icon="edit"
              value={form.summary}
              maxLength={REPORT_LIMITS.summaryMax}
              required
              ref={summaryRef}
              disabled={sending}
              placeholder={reportCopy.fields.summaryPlaceholder}
              aria-invalid={fieldErrors.summary ? true : undefined}
              aria-describedby={fieldErrors.summary ? ids.summary : undefined}
              onChange={(e) => set("summary", e.target.value)}
            />
            <div className="flex justify-between gap-2 px-1 text-caption text-text-secondary">
              <span id={ids.summary} className="text-danger">
                {fieldErrors.summary && fieldErrorText(fieldErrors.summary)}
              </span>
              <span>{reportCopy.counter(points(form.summary), REPORT_LIMITS.summaryMax)}</span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <DialogTextarea
              label={reportCopy.fields.details}
              rows={5}
              value={form.details}
              maxLength={REPORT_LIMITS.detailsMax}
              disabled={sending}
              placeholder={reportCopy.fields.detailsPlaceholder}
              aria-invalid={fieldErrors.details ? true : undefined}
              aria-describedby={fieldErrors.details ? ids.details : undefined}
              onChange={(e) => set("details", e.target.value)}
            />
            <div className="flex justify-between gap-2 px-1 text-caption text-text-secondary">
              <span id={ids.details} className="text-danger">
                {fieldErrors.details && fieldErrorText(fieldErrors.details)}
              </span>
              <span>{reportCopy.counter(points(form.details), REPORT_LIMITS.detailsMax)}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <input
              ref={fileRef}
              type="file"
              hidden
              multiple
              accept={IMAGE_LIMITS.types.join(",")}
              aria-label={reportCopy.images.label}
              disabled={sending}
              onChange={pick}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="min-h-control rounded-lg border border-divider px-3 text-label text-text-primary"
                disabled={sending || images.length >= IMAGE_LIMITS.maxCount}
                onClick={() => fileRef.current?.click()}
              >
                {reportCopy.images.add}
              </button>
              <span className="text-caption text-text-secondary">{reportCopy.images.hint}</span>
            </div>
            {refused.length > 0 && (
              <div role="status" className="text-caption text-danger">
                <p>{reportCopy.images.refusedTitle}</p>
                <ul>
                  {refused.map((r, i) => (
                    <li key={i} className="break-words">
                      {r.name}: {reportCopy.images.refused[r.reason]}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {images.length > 0 && (
              <ul className="flex flex-col gap-1">
                {images.map((r) => (
                  <li key={r.key} className="flex min-w-0 items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a local blob: preview */}
                    <img
                      src={r.url}
                      alt={DECORATIVE_ALT}
                      className="size-10 shrink-0 rounded object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-label text-text-primary">
                      {r.file.name}
                    </span>
                    <span className="shrink-0 text-caption text-text-secondary">
                      {formatBytes(r.file.size)}
                    </span>
                    <button
                      type="button"
                      className="min-h-control shrink-0 rounded-lg px-2 text-label text-text-secondary"
                      aria-label={reportCopy.images.remove(r.file.name)}
                      disabled={sending}
                      onClick={() => remove(r.key)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <DialogCheckbox
            label={reportCopy.includeTech}
            checked={form.includeTech}
            disabled={sending}
            onChange={(e) => set("includeTech", e.target.checked)}
          />

          <details className="rounded-lg border border-divider px-3 py-2 text-label">
            <summary className="min-h-control cursor-pointer content-center text-text-primary">
              {reportCopy.preview}
            </summary>
            {form.includeTech ? (
              <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                {tech.map((line) => (
                  <div key={line.key} className="contents">
                    <dt className="text-text-secondary">{reportCopy.contextLabels[line.key]}</dt>
                    <dd className="break-words font-mono text-caption text-text-primary">
                      {line.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-1 text-text-secondary">{reportCopy.previewOff}</p>
            )}
          </details>
        </>
      )}
    </EntityFormDialog>
  );
}
