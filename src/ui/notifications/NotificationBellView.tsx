import type { Ref } from "react";
import Link from "next/link";
import { Icon } from "../Icon";
import { notificationsCopy as copy } from "../copy/notifications";
import { badgeText } from "../requests/request-badge";
import type { NotificationItem } from "./notifications-api";
import {
  absoluteTime,
  notificationHref,
  notificationText,
  relativeTime,
} from "./notifications-state";
import type { NotificationsError, NotificationsStatus } from "./NotificationsProvider";

const TRIGGER =
  "state-layer relative inline-flex size-control flex-none cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-[color,background-color,transform] duration-(--duration-ui) ease-out hover:bg-canvas hover:text-text-primary active:scale-95";
const PANEL =
  "z-10 flex flex-col overflow-y-auto rounded-lg border border-border bg-surface shadow-dialog " +
  "fixed inset-x-2 top-16 max-h-[calc(100dvh-env(safe-area-inset-bottom)-(--spacing(32)))] " +
  "md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-96 md:max-h-[70dvh]";
const ROW =
  "flex min-h-control w-full items-start gap-3 px-4 py-3 text-left text-label no-underline";
const TEXT_BUTTON =
  "state-layer inline-flex min-h-control items-center rounded-lg px-3 text-label text-text-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50";

export type NotificationBellViewProps = {
  unread: number;
  open: boolean;
  items: readonly NotificationItem[];
  newIds: ReadonlySet<string>;
  now: number;
  nextCursor: string | null;
  status: NotificationsStatus;
  error: NotificationsError;
  /** Polite screen-reader text for new arrivals; null when there is none. */
  announcement: string | null;
  panelId: string;
  headingId: string;
  rootRef?: Ref<HTMLDivElement>;
  triggerRef?: Ref<HTMLButtonElement>;
  headingRef?: Ref<HTMLHeadingElement>;
  onToggle?: () => void;
  onMarkAll?: () => void;
  onLoadMore?: () => void;
  onRetry?: () => void;
  /** An item link was used: the panel closes. */
  onNavigate?: () => void;
};

function Row({
  item,
  isNew,
  now,
  onNavigate,
}: {
  item: NotificationItem;
  isNew: boolean;
  now: number;
  onNavigate?: () => void;
}) {
  const href = notificationHref(item);
  const body = (
    <>
      <span
        aria-hidden="true"
        className={`mt-2 size-2 flex-none rounded-full ${item.readAt === null || isNew ? "bg-workspace-primary" : "bg-transparent"}`}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="break-words">
          {isNew && <span className="sr-only">{copy.unreadSr} </span>}
          {notificationText(item)}
        </span>
        <span className="flex items-center gap-2 text-caption text-text-secondary">
          <time dateTime={item.createdAt} title={absoluteTime(item.createdAt)}>
            {relativeTime(item.createdAt, now)}
          </time>
          {isNew && (
            <span className="rounded-full bg-danger-tint px-2 text-caption font-semibold text-danger">
              {copy.newChip}
            </span>
          )}
        </span>
      </span>
    </>
  );
  const tone = item.readAt === null || isNew ? "text-text-primary" : "text-text-secondary";
  return (
    <li className="border-b border-divider last:border-b-0">
      {href === null ? (
        <div className={`${ROW} ${tone}`}>{body}</div>
      ) : (
        <Link href={href} onClick={onNavigate} className={`${ROW} state-layer ${tone}`}>
          {body}
        </Link>
      )}
    </li>
  );
}

/**
 * The bell trigger and its panel (NTF-01). Presentational: state and handlers come in as props. The panel is a
 * non-modal disclosure region (no focus trap), like the help menu.
 */
export function NotificationBellView({
  unread,
  open,
  items,
  newIds,
  now,
  nextCursor,
  status,
  error,
  announcement,
  panelId,
  headingId,
  rootRef,
  triggerRef,
  headingRef,
  onToggle,
  onMarkAll,
  onLoadMore,
  onRetry,
  onNavigate,
}: NotificationBellViewProps) {
  const pill = badgeText(unread);
  const label = copy.bell.label(unread);
  const inlineError = error === null ? null : copy.errors[error];
  return (
    <div ref={rootRef} className="relative flex-none">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        className={TRIGGER}
      >
        <Icon name="notifications" filled={unread > 0} size={22} />
        {pill !== null && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full border border-surface bg-danger-tint text-danger text-caption leading-4 font-semibold text-center"
          >
            {pill}
          </span>
        )}
      </button>
      {open && (
        <section
          id={panelId}
          aria-labelledby={headingId}
          data-slot="notification-panel"
          className={PANEL}
        >
          <div className="flex items-center justify-between gap-2 border-b border-divider px-4 py-2">
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="text-label font-semibold text-text-primary outline-none"
            >
              {copy.title}
            </h2>
            <button
              type="button"
              className={TEXT_BUTTON}
              disabled={unread === 0}
              onClick={onMarkAll}
            >
              {copy.markAll}
            </button>
          </div>
          {inlineError !== null && (
            <p role="alert" className="px-4 py-2 text-label text-danger">
              {inlineError}
            </p>
          )}
          {status === "error" && items.length === 0 ? (
            <div role="alert" className="flex flex-col items-start gap-2 px-4 py-4 text-label">
              <p className="text-danger">{copy.errors.list}</p>
              <button type="button" className={TEXT_BUTTON} onClick={onRetry}>
                {copy.retry}
              </button>
            </div>
          ) : status !== "ready" && items.length === 0 ? (
            <p aria-busy="true" className="px-4 py-4 text-label text-text-secondary">
              {copy.loading}
            </p>
          ) : items.length === 0 ? (
            <div className="flex flex-col gap-1 px-4 py-4 text-label">
              <p className="text-text-primary">{copy.empty}</p>
              <p className="text-caption text-text-secondary">{copy.retentionHint}</p>
            </div>
          ) : (
            <ul aria-busy={status === "loading"}>
              {items.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  isNew={newIds.has(item.id)}
                  now={now}
                  onNavigate={onNavigate}
                />
              ))}
            </ul>
          )}
          {nextCursor !== null && (
            <div className="border-t border-divider px-2 py-1">
              <button type="button" className={TEXT_BUTTON} onClick={onLoadMore}>
                {copy.loadMore}
              </button>
            </div>
          )}
        </section>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
