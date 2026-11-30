"use client";

import { useRef, useState } from "react";
import { REPORT_LIMITS, REPORT_TYPES } from "@/lib/report/contract";
import type { ReportError } from "@/lib/report/errors";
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
import { INITIAL_FORM, type ReportForm, type ReportPhase, type SendReport } from "./report-state";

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

const points = (s: string) => Array.from(s).length;

/** The report form. Local form state; sending is delegated to `onSend`, which returns the next phase. */
export function ReportDialog({
  open,
  tech,
  onSend,
  onClose,
  initial,
}: {
  open: boolean;
  /** The technical details snapshot taken when the dialog opened; the preview shows exactly these lines. */
  tech: readonly TechLine[];
  onSend: SendReport;
  onClose: () => void;
  /** Starting state, for tests. */
  initial?: { form?: ReportForm; phase?: ReportPhase };
}) {
  const [form, setForm] = useState<ReportForm>(initial?.form ?? INITIAL_FORM);
  const [phase, setPhase] = useState<ReportPhase>(initial?.phase ?? { name: "editing" });
  const busy = useRef(false);
  const summaryRef = useRef<HTMLInputElement>(null);

  const sending = phase.name === "sending";
  const sent = phase.name === "sent";
  const fieldErrors = phase.name === "editing" ? (phase.fieldErrors ?? {}) : {};
  const error = phase.name === "editing" && phase.error ? errorText(phase.error) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current || sent) return;
    busy.current = true;
    setPhase({ name: "sending" });
    try {
      setPhase(await onSend(form));
    } catch {
      setPhase({ name: "editing", error: { kind: "unknown" } });
    } finally {
      busy.current = false;
    }
  };

  const set = <K extends keyof ReportForm>(key: K, value: ReportForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const ids = { summary: "report-summary-error", details: "report-details-error" };

  return (
    <EntityFormDialog
      open={open}
      title={reportCopy.title}
      subtitle={sent ? undefined : reportCopy.subtitle}
      submitLabel={sent ? reportCopy.done : reportCopy.send}
      submittingLabel={reportCopy.sending}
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
        } else void submit(e);
      }}
    >
      {phase.name === "sent" ? (
        <div className="flex flex-col gap-2 py-2">
          <p className="text-label text-text-primary">{reportCopy.success}</p>
          {phase.reference && (
            <p className="text-label text-text-secondary">
              {reportCopy.reference}:{" "}
              <span className="select-all font-mono text-text-primary">{phase.reference}</span>
            </p>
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
