"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { RoomImportReport } from "@/lib/rooms/import";
import { saveBlob } from "../dashboard/save-blob";
import { importCopy } from "../copy/import";
import { Button } from "../Button";
import { EntityFormDialog } from "../EntityFormDialog";
import { Icon } from "../Icon";
import type { RoomImportApi } from "./room-import-api";
import {
  PICK,
  canConfirm,
  confirmStep,
  dryRunStep,
  issueText,
  roomImportErrorMessage,
  sortIssues,
  type RoomImportState,
  type RoomIssue,
} from "./room-import-state";

const copy = importCopy;
const RENDER_CAP = 200;

/** One row per issue, errors first. Every cell is React text: nothing from the file is rendered as HTML. */
export function ImportRoomIssuesTable({
  issues,
  showAll,
  onShowAll,
}: {
  issues: RoomIssue[];
  showAll: boolean;
  onShowAll: () => void;
}) {
  const shown = showAll ? issues : issues.slice(0, RENDER_CAP);
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full border-collapse text-left text-label">
        <caption className="sr-only">{copy.issuesCaption}</caption>
        <thead>
          <tr className="border-b border-divider text-text-secondary">
            <th scope="col" className="sticky top-0 bg-surface px-2 py-2 font-semibold">
              {copy.headers.row}
            </th>
            <th scope="col" className="sticky top-0 bg-surface px-2 py-2 font-semibold">
              {copy.headers.column}
            </th>
            <th scope="col" className="sticky top-0 bg-surface px-2 py-2 font-semibold">
              {copy.headers.reason}
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((issue, i) => (
            <tr key={i} className="border-b border-divider bg-danger-tint align-top text-danger">
              <td className="px-2 py-2">{issue.row}</td>
              <td className="px-2 py-2">
                {issue.column === null
                  ? copy.wholeRow
                  : ((copy.columns as Record<string, string>)[issue.column] ?? issue.column)}
              </td>
              <td className="px-2 py-2 text-text-primary">
                <span className="inline-flex items-center gap-1">
                  <Icon name="block" size={16} />
                  {issueText(issue)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!showAll && issues.length > RENDER_CAP && (
        <Button variant="tonal" size="sm" onClick={onShowAll}>
          {copy.showAll(issues.length)}
        </Button>
      )}
    </div>
  );
}

/** The step content. Pure: state and handlers come from props. */
export function ImportRoomsBody({
  state,
  fileInputId,
  hintId,
  blockedId,
  headingRef,
  showAll,
  onShowAll,
  onFile,
  onTemplate,
  onChooseAnother,
  onRetry,
}: {
  state: RoomImportState;
  fileInputId: string;
  hintId: string;
  blockedId: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
  showAll: boolean;
  onShowAll: () => void;
  onFile?: (file: File) => void;
  onTemplate?: () => void;
  onChooseAnother?: () => void;
  onRetry?: (file: File) => void;
}) {
  if (state.phase === "checking") {
    return (
      <div aria-busy="true" role="status" className="py-6 text-label text-text-secondary">
        <p>{copy.fileName(state.file.name)}</p>
        <p>{copy.checking}</p>
      </div>
    );
  }

  if (state.phase === "done") {
    const { summary } = state.report;
    return (
      <div className="flex flex-col gap-3">
        <h3 ref={headingRef} tabIndex={-1} className="text-label font-semibold outline-none">
          {copy.done.title}
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-label">
          <dt className="text-text-secondary">{copy.done.rooms}</dt>
          <dd>{summary.rooms}</dd>
          <dt className="text-text-secondary">{copy.done.seats}</dt>
          <dd>{summary.seats}</dd>
        </dl>
      </div>
    );
  }

  if (state.phase === "preview" || state.phase === "importing") {
    const { report } = state;
    const issues = sortIssues(report);
    return (
      <div className="flex flex-col gap-3">
        <p className="text-label text-text-secondary">{copy.fileName(state.file.name)}</p>
        <h3
          ref={headingRef}
          tabIndex={-1}
          role="status"
          className="text-label font-semibold outline-none"
        >
          {copy.counts(report.errors.length, report.rows)}
        </h3>
        <p className="text-label text-text-secondary">
          {copy.wouldDo(report.summary.rooms, report.summary.seats)}
        </p>
        {report.errors.length > 0 && (
          <p id={blockedId} className="text-label font-semibold text-danger">
            {copy.blockedReason(report.errors.length)}
          </p>
        )}
        {issues.length === 0 ? (
          <p className="text-label text-text-secondary">{copy.noIssues}</p>
        ) : (
          <ImportRoomIssuesTable issues={issues} showAll={showAll} onShowAll={onShowAll} />
        )}
        <div>
          <Button
            variant="tonal"
            size="sm"
            onClick={onChooseAnother}
            disabled={state.phase === "importing"}
          >
            {copy.chooseAnother}
          </Button>
        </div>
      </div>
    );
  }

  // pick
  return (
    <div className="flex flex-col gap-3">
      <p className="text-label text-text-secondary">{copy.steps}</p>
      <div className="flex flex-col items-start gap-1">
        <Button variant="tonal" icon="description" onClick={onTemplate}>
          {copy.templateButton}
        </Button>
        <p className="text-label font-normal text-text-secondary">{copy.templateNote}</p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={fileInputId} className="text-label text-text-primary">
          {copy.fileLabel}
        </label>
        <input
          id={fileInputId}
          type="file"
          accept=".csv,text/csv"
          aria-describedby={hintId}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) onFile?.(file);
          }}
          className="text-label text-text-primary"
        />
        <p id={hintId} className="text-label font-normal text-text-secondary">
          {copy.fileHint}
        </p>
      </div>
      {state.retryFile && (
        <div>
          <Button variant="tonal" size="sm" onClick={() => onRetry?.(state.retryFile!)}>
            {copy.checkAgain}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Submit button state of a step: the confirm, then Close once done. */
export function submitState(state: RoomImportState) {
  const importing = state.phase === "importing";
  const count = state.phase === "preview" || importing ? state.report.summary.rooms : 0;
  return {
    label:
      state.phase === "done"
        ? copy.done.close
        : state.phase === "preview" || importing
          ? copy.confirm(count)
          : copy.entry,
    disabled: state.phase === "done" ? false : !canConfirm(state),
    submitting: importing,
  };
}

/** The dialog for one state. Pure: the container owns state and requests. */
export function ImportRoomsView({
  open,
  state,
  showAll,
  onShowAll,
  onClose,
  onSubmit,
  onFile,
  onTemplate,
  onChooseAnother,
  onRetry,
  headingRef,
}: {
  open: boolean;
  state: RoomImportState;
  showAll: boolean;
  onShowAll: () => void;
  onClose: () => void;
  onSubmit: () => void;
  onFile?: (file: File) => void;
  onTemplate?: () => void;
  onChooseAnother?: () => void;
  onRetry?: (file: File) => void;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const fileInputId = useId();
  const hintId = useId();
  const blockedId = useId();
  const submit = submitState(state);
  const errorCode = state.phase === "pick" || state.phase === "preview" ? state.error : null;
  const blocked = state.phase === "preview" && state.report.errors.length > 0;
  return (
    <EntityFormDialog
      open={open}
      title={copy.title}
      subtitle={copy.subtitle}
      submitLabel={submit.label}
      submittingLabel={copy.importing}
      submitting={submit.submitting}
      submitDisabled={submit.disabled}
      submitDescribedBy={blocked ? blockedId : undefined}
      dismissible={state.phase !== "checking" && state.phase !== "importing"}
      showCancel={state.phase !== "done"}
      cancelLabel={copy.close}
      wide
      scrollable
      error={errorCode ? roomImportErrorMessage(errorCode) : null}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <ImportRoomsBody
        state={state}
        fileInputId={fileInputId}
        hintId={hintId}
        blockedId={blockedId}
        headingRef={headingRef}
        showAll={showAll}
        onShowAll={onShowAll}
        onFile={onFile}
        onTemplate={onTemplate}
        onChooseAnother={onChooseAnother}
        onRetry={onRetry}
      />
    </EntityFormDialog>
  );
}

/** ROO-04 import: pick a CSV, review the dry run, confirm. Never retries a confirm on its own. */
export function ImportRoomsDialog({
  open,
  api,
  onClose,
  onDone,
}: {
  open: boolean;
  api: RoomImportApi;
  onClose: () => void;
  onDone: (report: RoomImportReport) => void;
}) {
  const [state, setState] = useState<RoomImportState>(PICK);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const runId = useRef(0);
  const busy = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // A fresh dialog each time it opens; a late result of an earlier run is ignored.
  useEffect(() => {
    runId.current += 1;
    busy.current = false;
    setState(PICK);
    setTemplateError(null);
    setShowAll(false);
  }, [open]);

  // The heading carries the result; focus it once a step with a heading is shown.
  useEffect(() => {
    if (state.phase === "preview" || state.phase === "done") headingRef.current?.focus();
  }, [state.phase]);

  async function check(file: File) {
    const id = ++runId.current;
    setTemplateError(null);
    setShowAll(false);
    setState({ phase: "checking", file });
    const next = await dryRunStep(api, file);
    if (id === runId.current) setState(next);
  }

  async function confirm() {
    if (busy.current || state.phase !== "preview" || !canConfirm(state)) return;
    busy.current = true;
    const id = ++runId.current;
    const { file, report } = state;
    setState({ phase: "importing", file, report });
    const next = await confirmStep(api, file, report);
    busy.current = false;
    if (id !== runId.current) return;
    setShowAll(false);
    setState(next);
    if (next.phase === "done") onDone(next.report);
  }

  async function template() {
    const res = await api.template();
    if (res.ok) {
      setTemplateError(null);
      saveBlob(res.blob, res.filename);
    } else {
      setTemplateError(res.code);
    }
  }

  const shown: RoomImportState =
    state.phase === "pick" && templateError ? { ...state, error: templateError } : state;

  return (
    <ImportRoomsView
      open={open}
      state={shown}
      showAll={showAll}
      onShowAll={() => setShowAll(true)}
      onClose={onClose}
      onSubmit={() => {
        if (state.phase === "done") onClose();
        else void confirm();
      }}
      onFile={(file) => void check(file)}
      onTemplate={() => void template()}
      onChooseAnother={() => {
        runId.current += 1;
        setShowAll(false);
        setState(PICK);
      }}
      onRetry={(file) => void check(file)}
      headingRef={headingRef}
    />
  );
}
