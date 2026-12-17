"use client";

import { useEffect, useRef } from "react";
import type { PreviewRow, PreviewSummary } from "@/lib/invitations/bulk-preview";
import { failedRows } from "@/lib/invitations/bulk-preview";
import { progress, type BulkRow, type BulkState } from "@/lib/invitations/bulk-send";
import { BULK_INPUT_MAX_CHARS, type ParsedAddresses } from "@/lib/invitations/parse-addresses";
import { Button } from "../Button";
import { Card } from "../Card";
import { DialogTextarea, EntityFormDialog } from "../EntityFormDialog";
import { authErrorMessage } from "../copy/auth";
import { apiErrorMessage } from "../copy/api";
import { invitationsBulkCopy as c } from "../copy/invitations-bulk";
import { formatInviteDate } from "../members/members-state";
import { TABLE_CELL, TABLE_HEAD, TABLE_ROW } from "../table";
import { InviteModeSwitch } from "./InviteModeSwitch";
import { useBulkInvite, type BulkStage, type KnownState } from "./useBulkInvite";

const SHOWN_MAX = 80;
const shown = (raw: string) => (raw.length > SHOWN_MAX ? `${raw.slice(0, SHOWN_MAX)}…` : raw);

export type BulkInviteViewProps = {
  open: boolean;
  stage: BulkStage;
  text: string;
  parsed: ParsedAddresses;
  known: KnownState;
  preview: PreviewRow[];
  counts: PreviewSummary;
  state: BulkState;
  copyNotice: string | null;
  onText: (v: string) => void;
  onSingle: () => void;
  onClose: () => void;
  onReview: () => void;
  onBack: () => void;
  onReloadKnown: () => void;
  onSend: () => void;
  onStop: () => void;
  onRetry: () => void;
  onCopy: () => void;
};

function rowDetail(r: BulkRow): string {
  if (r.status === "skipped" && r.reason) return c.skipReason[r.reason];
  if (r.status === "refused") return authErrorMessage({ code: (r.code ?? "unknown") as never });
  if (r.status === "sent" && r.expiresAt) return c.expires(formatInviteDate(r.expiresAt));
  if (r.status === "sentNotRecorded") {
    return `${c.sentNotRecordedHint}${r.expiresAt ? ` ${c.expires(formatInviteDate(r.expiresAt))}` : ""}`;
  }
  return "";
}

function AddressTable({
  caption,
  rows,
}: {
  caption: string;
  rows: { key: number; address: string; status: string; detail: string }[];
}) {
  return (
    <div role="region" tabIndex={0} aria-label={caption} className="max-h-72 overflow-auto">
      <Card>
        <table className="w-full min-w-128 border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-divider">
              <th scope="col" className={TABLE_HEAD}>
                {c.columns.address}
              </th>
              <th scope="col" className={TABLE_HEAD}>
                {c.columns.status}
              </th>
              <th scope="col" className={TABLE_HEAD}>
                {c.columns.detail}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={TABLE_ROW}>
                <th scope="row" className={`${TABLE_CELL} break-all text-left font-normal`}>
                  {r.address}
                </th>
                <td className={`${TABLE_CELL} whitespace-nowrap`}>{r.status}</td>
                <td className={TABLE_CELL}>{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

/** Pure view of the bulk invite dialog: edit -> preview -> running -> done. No role picker: always User. */
export function BulkInviteView(p: BulkInviteViewProps) {
  const summaryRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (p.stage === "done") summaryRef.current?.focus();
  }, [p.stage]);

  const prog = progress(p.state.rows);
  const failed = failedRows(p.state.rows).length;
  const skipped = p.counts.invalid + p.counts.duplicate + p.counts.member + p.counts.invited;
  const running = p.stage === "running";
  const ready = p.known.status === "ready";

  const submitLabel =
    p.stage === "edit"
      ? c.review
      : p.stage === "preview"
        ? c.send(p.counts.will)
        : running
          ? c.sending
          : c.done;
  const submitDisabled =
    p.stage === "edit"
      ? p.parsed.rows.length === 0 || p.parsed.tooMany
      : p.stage === "preview"
        ? !ready || p.counts.will === 0
        : false;
  const onSubmit = () => {
    if (p.stage === "edit") p.onReview();
    else if (p.stage === "preview") p.onSend();
    else if (p.stage === "done") p.onClose();
  };

  return (
    <EntityFormDialog
      open={p.open}
      title={c.title}
      subtitle={c.subtitle}
      submitLabel={submitLabel}
      cancelLabel={c.close}
      showCancel={!running}
      submitting={running}
      submittingLabel={c.sending}
      submitDisabled={submitDisabled}
      dismissible={!running}
      wide
      scrollable
      onClose={p.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <InviteModeSwitch mode="bulk" disabled={running} onChange={() => p.onSingle()} />

      {p.stage === "edit" && (
        <>
          <DialogTextarea
            label={c.textLabel}
            value={p.text}
            onChange={(e) => p.onText(e.target.value)}
            rows={8}
            maxLength={BULK_INPUT_MAX_CHARS}
            spellCheck={false}
            autoComplete="off"
            aria-describedby="bulk-invite-hint"
            aria-invalid={p.parsed.tooMany || undefined}
          />
          <p id="bulk-invite-hint" className="px-1 text-label text-text-secondary">
            {c.hint}
          </p>
          {p.parsed.tooMany && (
            <p role="alert" className="px-1 text-label text-danger">
              {c.tooMany}
            </p>
          )}
        </>
      )}

      {p.stage === "preview" && (
        <>
          {p.known.status === "loading" && (
            <p role="status" className="px-1 text-label text-text-secondary">
              {c.loadingKnown}
            </p>
          )}
          {p.known.status === "error" && (
            <div className="flex flex-col items-start gap-2 px-1">
              <p role="alert" className="text-label text-danger">
                {apiErrorMessage(p.known.code)}
              </p>
              <Button variant="tonal" size="sm" onClick={p.onReloadKnown}>
                {c.knownRetry}
              </Button>
            </div>
          )}
          {ready && (
            <>
              <p className="px-1 text-label text-text-primary">
                {c.summary({ will: p.counts.will, skipped })}
              </p>
              {p.counts.will === 0 && (
                <p className="px-1 text-label text-text-secondary">{c.nothingToSend}</p>
              )}
              <AddressTable
                caption={c.previewCaption}
                rows={p.preview.map((r, key) => ({
                  key,
                  address: r.email ?? shown(r.raw),
                  status: c.previewStatus[r.status],
                  detail: r.status === "will" ? "" : c.skipReason[r.status],
                }))}
              />
            </>
          )}
          <div>
            <Button variant="tonal" size="sm" onClick={p.onBack}>
              {c.back}
            </Button>
          </div>
        </>
      )}

      {(running || p.stage === "done") && (
        <>
          <p
            ref={summaryRef}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            className="px-1 text-label font-semibold text-text-primary outline-none"
          >
            {p.stage === "done" ? c.finished(prog) : c.progress(prog)}
          </p>
          {running && p.state.waiting !== null && (
            <p className="px-1 text-label text-text-secondary">
              {c.waitingNotice(p.state.waiting)}
            </p>
          )}
          {running && <p className="px-1 text-label text-text-secondary">{c.keepOpen}</p>}
          {p.state.stopCode && (
            <p role="alert" className="px-1 text-label text-danger">
              {authErrorMessage({ code: p.state.stopCode as never })} {c.stopped}
            </p>
          )}
          <AddressTable
            caption={c.resultsCaption}
            rows={p.state.rows.map((r) => ({
              key: r.key,
              address: r.email ?? shown(r.raw),
              status: c.rowStatus[r.status],
              detail: rowDetail(r),
            }))}
          />
          {running && (
            <div>
              <Button variant="tonal" size="sm" onClick={p.onStop}>
                {c.stop}
              </Button>
            </div>
          )}
          {p.stage === "done" && failed > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="tonal" size="sm" onClick={p.onRetry}>
                {c.retryFailed}
              </Button>
              <Button variant="tonal" size="sm" onClick={p.onCopy}>
                {c.copyFailed}
              </Button>
              {p.copyNotice && (
                <span role="status" className="text-label text-text-secondary">
                  {p.copyNotice}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </EntityFormDialog>
  );
}

/** The bulk dialog with its state; mounted only in bulk mode, so leaving the page aborts a run. */
export function BulkInviteDialog({
  open,
  onClose,
  onSingle,
}: {
  open: boolean;
  onClose: () => void;
  onSingle: () => void;
}) {
  const b = useBulkInvite();
  return (
    <BulkInviteView
      open={open}
      stage={b.stage}
      text={b.text}
      parsed={b.parsed}
      known={b.known}
      preview={b.preview}
      counts={b.counts}
      state={b.state}
      copyNotice={b.copyNotice}
      onText={b.setText}
      onSingle={onSingle}
      onClose={() => {
        b.reset();
        onClose();
      }}
      onReview={b.review}
      onBack={b.back}
      onReloadKnown={b.reloadKnown}
      onSend={b.send}
      onStop={b.stop}
      onRetry={b.retry}
      onCopy={b.copyFailed}
    />
  );
}
