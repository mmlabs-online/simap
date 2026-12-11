import { useId } from "react";
import type { AdminAnnouncement } from "@/lib/announcements/types";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { apiErrorMessage } from "../copy/api";
import { announcementsCopy } from "../copy/announcements";
import { DialogField, DialogTextarea } from "../EntityFormDialog";
import { formatAuditTime } from "../audit/audit-state";
import { AnnouncementCard } from "./AnnouncementCard";
import { ANNOUNCEMENT_LIMITS } from "@/lib/announcements/types";
import {
  codePoints,
  type AnnouncementDraft,
  type AnnouncementField,
  type FieldErrors,
} from "./announcement-form";
import { senderLabel } from "./announcements-state";

const copy = announcementsCopy.admin;

export type HistoryViewState = {
  status: "loading" | "error" | "ready";
  items: AdminAnnouncement[];
  errorCode: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  moreErrorCode: string | null;
};

export type AnnouncementsViewProps = {
  access: "ok" | "forbidden";
  history: HistoryViewState;
  current: AdminAnnouncement | null;
  draft: AnnouncementDraft;
  /** Errors to show now (after a Publish attempt or a server 422). */
  errors: FieldErrors;
  notice: { tone: "success" | "error"; text: string } | null;
  withdrawing: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
  onField: (field: AnnouncementField, value: string) => void;
  onPublish: () => void;
  onWithdraw: () => void;
};

/** The Announcements page body (NTF-02). Pure: data and handlers come from props. */
export function AnnouncementsView(props: AnnouncementsViewProps) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display text-text-primary">{copy.title}</h1>
        <p className="text-body text-text-secondary">{copy.lead}</p>
      </div>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {copy.noAccess}
          </p>
        </Card>
      ) : (
        <Body {...props} />
      )}
    </div>
  );
}

function Body(p: AnnouncementsViewProps) {
  return (
    <>
      {p.notice &&
        (p.notice.tone === "error" ? (
          <p role="alert" className="text-label font-semibold text-danger">
            {p.notice.text}
          </p>
        ) : (
          <p role="status" className="text-label font-semibold text-success">
            {p.notice.text}
          </p>
        ))}
      <CurrentSection {...p} />
      <FormSection {...p} />
      <PreviewSection draft={p.draft} />
      <HistorySection {...p} />
    </>
  );
}

function Chips({ a }: { a: AdminAnnouncement }) {
  return (
    <>
      {a.versionLabel !== null && <Pill label={a.versionLabel} tone="info" />}
      {a.current && <Pill label={copy.history.currentChip} tone="success" />}
    </>
  );
}

function CurrentSection(p: AnnouncementsViewProps) {
  const headingId = useId();
  const { history, current } = p;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-title text-text-primary">
        {copy.current.heading}
      </h2>
      <Card className="flex flex-col gap-3 p-4 md:p-6">
        {history.status === "loading" ? (
          <p aria-busy="true" className="text-label text-text-secondary">
            {copy.loading}
          </p>
        ) : history.status === "error" ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(history.errorCode ?? "internal")}
            </p>
            <Button variant="tonal" onClick={p.onRetry}>
              {copy.retry}
            </Button>
          </div>
        ) : current === null ? (
          <p className="text-label text-text-secondary">{copy.current.none}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-label font-semibold break-words text-text-primary">
                {current.title}
              </p>
              <Chips a={current} />
            </div>
            <Meta a={current} />
            <div>
              <Button variant="outlined" disabled={p.withdrawing} onClick={p.onWithdraw}>
                {copy.current.withdraw}
              </Button>
            </div>
          </>
        )}
      </Card>
    </section>
  );
}

function Meta({ a }: { a: AdminAnnouncement }) {
  return (
    <ul className="flex flex-col gap-1 text-caption text-text-secondary">
      <li>{copy.history.sentBy(senderLabel(a))}</li>
      <li>{copy.history.published(formatAuditTime(a.publishedAt))}</li>
      <li>
        {a.withdrawnAt === null
          ? copy.history.notWithdrawn
          : copy.history.withdrawn(formatAuditTime(a.withdrawnAt))}
      </li>
      <li>{copy.history.closedBy(a.closedCount)}</li>
    </ul>
  );
}

const MAX: Record<AnnouncementField, number> = {
  title: ANNOUNCEMENT_LIMITS.titleMax,
  versionLabel: ANNOUNCEMENT_LIMITS.versionLabelMax,
  body: ANNOUNCEMENT_LIMITS.bodyMax,
};

function Counter({ field, value }: { field: AnnouncementField; value: string }) {
  const n = codePoints(value);
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 tabular-nums ${n > MAX[field] ? "text-danger" : ""}`}
    >
      {copy.form.counter(n, MAX[field])}
    </span>
  );
}

function FormSection(p: AnnouncementsViewProps) {
  const headingId = useId();
  const ids = { title: useId(), versionLabel: useId(), body: useId() };
  const hintId = useId();
  const errorText = (f: AnnouncementField) => {
    const code = p.errors[f];
    return code ? apiErrorMessage(code) : null;
  };
  const aria = (f: AnnouncementField, extra?: string) => {
    const err = p.errors[f];
    const describedBy = [err ? `${ids[f]}-error` : null, extra].filter(Boolean).join(" ");
    return {
      "aria-invalid": err ? true : undefined,
      "aria-describedby": describedBy || undefined,
    } as const;
  };
  const row = (f: AnnouncementField, hint?: { id: string; text: string }) => {
    const err = errorText(f);
    return (
      <div className="flex items-start justify-between gap-3 text-label text-text-secondary">
        <div className="flex flex-col gap-1">
          {err && (
            <p id={`${ids[f]}-error`} className="text-danger">
              {err}
            </p>
          )}
          {hint && <p id={hint.id}>{hint.text}</p>}
        </div>
        <Counter field={f} value={p.draft[f]} />
      </div>
    );
  };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-title text-text-primary">
        {copy.form.heading}
      </h2>
      <Card className="p-4 md:p-6">
        <form
          noValidate
          className="flex max-w-3xl flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            p.onPublish();
          }}
        >
          <DialogField
            label={copy.form.titleLabel}
            icon="edit"
            type="text"
            autoComplete="off"
            placeholder={copy.form.titlePlaceholder}
            value={p.draft.title}
            onChange={(e) => p.onField("title", e.target.value)}
            {...aria("title")}
          />
          {row("title")}
          <DialogField
            label={copy.form.versionLabel}
            icon="sell"
            type="text"
            autoComplete="off"
            placeholder={copy.form.versionPlaceholder}
            value={p.draft.versionLabel}
            onChange={(e) => p.onField("versionLabel", e.target.value)}
            {...aria("versionLabel")}
          />
          {row("versionLabel")}
          <DialogTextarea
            label={copy.form.bodyLabel}
            rows={8}
            placeholder={copy.form.bodyPlaceholder}
            value={p.draft.body}
            onChange={(e) => p.onField("body", e.target.value)}
            {...aria("body", hintId)}
          />
          {row("body", { id: hintId, text: copy.form.bodyHint })}
          <div>
            <Button type="submit">{copy.form.publish}</Button>
          </div>
        </form>
      </Card>
    </section>
  );
}

function PreviewSection({ draft }: { draft: AnnouncementDraft }) {
  const headingId = useId();
  const empty = draft.title.trim() === "" && draft.body.trim() === "";
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-title text-text-primary">
        {copy.preview.heading}
      </h2>
      {empty ? (
        <p className="text-label text-text-secondary">{copy.preview.empty}</p>
      ) : (
        <div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-divider bg-surface">
          <AnnouncementCard
            title={draft.title.trim()}
            versionLabel={draft.versionLabel.trim() || null}
            body={draft.body}
          />
        </div>
      )}
    </section>
  );
}

function HistorySection(p: AnnouncementsViewProps) {
  const headingId = useId();
  const { history } = p;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-title text-text-primary">
        {copy.history.heading}
      </h2>
      {history.status === "ready" &&
        (history.items.length === 0 ? (
          <p className="text-label text-text-secondary">{copy.history.empty}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {history.items.map((a) => (
              <li key={a.id}>
                <Card className="flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-label font-semibold break-words text-text-primary">
                      {a.title}
                    </p>
                    <Chips a={a} />
                  </div>
                  <Meta a={a} />
                </Card>
              </li>
            ))}
          </ul>
        ))}
      {history.status === "ready" && history.hasMore && (
        <div className="flex flex-col items-start gap-2">
          {history.moreErrorCode && (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(history.moreErrorCode)}
            </p>
          )}
          <Button variant="tonal" disabled={history.loadingMore} onClick={p.onLoadMore}>
            {history.moreErrorCode ? copy.retry : copy.history.loadMore}
          </Button>
        </div>
      )}
    </section>
  );
}
