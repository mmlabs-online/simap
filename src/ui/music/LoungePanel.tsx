"use client";

import type { ReactNode, RefObject } from "react";
import { useEffect, useId, useRef, useState } from "react";
import type { IconName } from "@/lib/icons";
import { formatDuration } from "@/lib/music/format";
import { loungeView, ownTracks } from "@/lib/music/lounge-view";
import { filterQueue } from "@/lib/music/queue-filter";
import type { LoungeItemDto, MusicLibraryTrackDto, MusicStateDto } from "@/lib/music/types";
import { Button } from "../Button";
import { CLIP } from "../clip";
import { musicCopy } from "../copy/music";
import { Icon } from "../Icon";
import type { LoungeApi } from "./lounge-api";
import type { PointsMemberApi } from "../points/points-member-api";
import {
  addPrice,
  costCheck,
  costReason,
  expectedPriceOf,
  skipControl,
  skipPrice,
  uploadPrice,
  type LoungeCost,
} from "./lounge-cost";
import { BalanceLine, PricedText } from "./LoungePrice";
import type { MusicApi } from "./music-api";
import type { Refresh } from "./music-panel-actions";
import { uploadedByText } from "./music-state";
import { LoungeUploadForm, type LoungeUploadFormProps } from "./LoungeUploadForm";
import { TrackPicker } from "./TrackPicker";
import { useLoungePanel } from "./useLoungePanel";
import type { TrackLibraryStatus } from "./useTrackLibrary";

const copy = musicCopy.lounge;
const pickerCopy = musicCopy.picker;

export type LoungePanelViewProps = {
  state: MusicStateDto;
  /** Checked in to this room: shows Add track. A display gate only, the server enforces it. */
  checkedInHere: boolean;
  /** Shows Remove. A display gate only: the server enforces Admin. */
  isAdmin: boolean;
  /** The viewer's member id (null until known): decides whether the playing item is one's own. */
  ownMemberId: string | null;
  /** Prices and balance (PTS-12); `off` while points are off. */
  cost: LoungeCost;
  onRetryCost: () => void;
  busy: boolean;
  error: string | null;
  announce: string;
  onRemove: (itemId: string) => void;
  /** Client-side filter over the queue (title or artist). */
  queueSearch: { query: string; onQuery: (q: string) => void };
  headingRef?: RefObject<HTMLHeadingElement | null>;
  add: {
    open: boolean;
    onToggle: () => void;
    status: TrackLibraryStatus;
    tracks: readonly MusicLibraryTrackDto[];
    query: string;
    onQuery: (q: string) => void;
    onAdd: (trackId: string) => void;
    onRetry: () => void;
  };
  /** "My uploads": the viewer's own tracks with Delete my upload (OQ-181), open with or without a check-in. */
  mine: {
    open: boolean;
    onToggle: () => void;
    status: TrackLibraryStatus;
    tracks: readonly MusicLibraryTrackDto[];
    /** The track whose inline confirm is open. */
    confirmId: string | null;
    onAskDelete: (trackId: string) => void;
    onCancelDelete: () => void;
    onDelete: (trackId: string) => void;
    onRetry: () => void;
  };
  /** Skip on the playing item. `confirm` is the open paid-skip confirm with the price the member saw. */
  skip: {
    confirm: { itemId: string; price: number } | null;
    onAsk: (itemId: string, price: number) => void;
    onCancel: () => void;
    onSkip: (item: LoungeItemDto, own: boolean, price: number | null) => void;
  };
  /** "Upload MP3" for a member checked in here (PRE-15). Only one of Add track, My uploads and Upload is open. */
  upload: { open: boolean; onToggle: () => void } & Omit<
    LoungeUploadFormProps,
    "full" | "price" | "costBlock"
  >;
};

const uploaderLine = (item: LoungeItemDto): string | null =>
  item.uploadedBy && item.uploadedAt
    ? uploadedByText(item.uploadedBy.name, item.uploadedBy.deactivated, item.uploadedAt)
    : null;

const Uploader = ({ item }: { item: LoungeItemDto }) => {
  const line = uploaderLine(item);
  return line ? <p className="break-words text-caption text-text-secondary">{line}</p> : null;
};

/** The one-line meta of a queue row: artist, added by, duration and the uploader. */
const queueMeta = (item: LoungeItemDto): string =>
  [
    item.track.artist ?? musicCopy.list.noArtist,
    copy.addedBy(item.addedBy.name),
    formatDuration(item.track.durationMs),
    uploaderLine(item),
  ]
    .filter((x) => x !== null)
    .join(" · ");

const Artist = ({ artist }: { artist: string | null }) => (
  <span className={`text-caption text-text-secondary ${CLIP}`}>
    {artist ?? musicCopy.list.noArtist}
  </span>
);

/** The body of the lounge dialog: now playing and the queue for everyone, Add track for members checked in here. */
export function LoungePanelView(p: LoungePanelViewProps) {
  const listId = useId();
  const addId = useId();
  const mineId = useId();
  const uploadId = useId();
  const pointsOn = p.cost.kind === "on";
  const v = loungeView(p.state, {
    checkedInHere: p.checkedInHere,
    isAdmin: p.isAdmin,
    memberId: p.ownMemberId,
    pointsOn,
  });
  const addShown = expectedPriceOf(p.cost, addPrice);
  const uploadShown = expectedPriceOf(p.cost, uploadPrice);
  const uploadBlock = costReason(costCheck(p.cost, uploadPrice));
  const rows = filterQueue(v.items, p.queueSearch.query);
  const guard = (fn: () => void) => () => {
    if (!p.busy) fn();
  };

  return (
    <>
      <section
        aria-label={copy.nowPlaying}
        className="flex items-start gap-3 rounded-xl border border-border bg-ink-tint p-3"
      >
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${
            v.playing ? "bg-workspace-action text-on-action" : "bg-surface text-text-secondary"
          }`}
        >
          <Icon name={v.playing ? "graphic_eq" : "music_note"} size={24} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-caption font-semibold uppercase tracking-wide text-text-secondary">
            {copy.nowPlaying}
          </h3>
          {v.playing ? (
            <>
              <p className={`text-body font-semibold ${CLIP}`}>{v.playing.track.title}</p>
              <Artist artist={v.playing.track.artist} />
              <p className={`text-caption text-text-secondary ${CLIP}`}>
                {copy.addedBy(v.playing.addedBy.name)}
              </p>
              <Uploader item={v.playing} />
            </>
          ) : (
            <p className="text-label text-text-secondary">{copy.nothingPlaying}</p>
          )}
        </div>
      </section>

      <section aria-labelledby={listId} className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3
            id={listId}
            ref={p.headingRef}
            tabIndex={-1}
            className="text-label font-semibold outline-none"
          >
            {copy.queueHeading}
          </h3>
          {v.items.length > 0 && (
            <span className="text-caption text-text-secondary">
              {rows.length === v.items.length
                ? copy.queueCount(v.items.length)
                : copy.queueFiltered(rows.length, v.items.length)}
            </span>
          )}
        </div>
        {v.items.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-border px-3 py-4 text-center">
            <Icon name="queue_music" size={28} className="text-text-secondary" />
            <p className="text-label text-text-secondary">{copy.queueEmpty}</p>
          </div>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-caption text-text-secondary">{copy.queueSearchLabel}</span>
              <input
                type="search"
                value={p.queueSearch.query}
                placeholder={copy.queueSearchPlaceholder}
                onChange={(e) => p.queueSearch.onQuery(e.target.value)}
                className="min-h-control rounded-lg border border-border-strong bg-surface px-3 text-label text-text-primary outline-none placeholder:text-text-secondary"
              />
            </label>
            {rows.length === 0 ? (
              <p className="text-label text-text-secondary">{copy.queueNoMatch}</p>
            ) : (
              <ol className="flex flex-col divide-y divide-divider overflow-hidden rounded-xl border border-border">
                {rows.map(({ item, index: i }) => {
                  const head = v.playing !== null && i === 0;
                  const label = head ? copy.removePlayingLabel : copy.removeLabel;
                  return (
                    <li
                      key={item.id}
                      aria-current={head ? "true" : undefined}
                      className={`flex items-center gap-3 px-3 py-2 ${head ? "flex-wrap bg-ink-tint" : ""}`}
                    >
                      <span
                        aria-hidden
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-semibold ${
                          head
                            ? "bg-workspace-action text-on-action"
                            : "bg-ink-tint text-text-secondary"
                        }`}
                      >
                        {head ? <Icon name="graphic_eq" size={16} /> : i + 1}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        {head && (
                          <span className="text-caption font-semibold text-workspace-action">
                            {copy.nowPlayingBadge}
                          </span>
                        )}
                        <span
                          className="truncate text-label font-semibold"
                          title={item.track.title}
                        >
                          {item.track.title}
                        </span>
                        <span
                          data-queue-meta
                          className="truncate text-caption text-text-secondary"
                          title={queueMeta(item)}
                        >
                          {queueMeta(item)}
                          <span className="sr-only">
                            {" · "}
                            {copy.position(i + 1, v.items.length)}
                          </span>
                        </span>
                      </span>
                      {v.canRemove && (
                        <Button
                          variant="text"
                          size="sm"
                          data-item-id={item.id}
                          aria-label={label(item.track.title, item.addedBy.name)}
                          aria-disabled={p.busy || undefined}
                          onClick={guard(() => p.onRemove(item.id))}
                        >
                          {copy.remove}
                        </Button>
                      )}
                      {head && v.skip?.itemId === item.id && (
                        <SkipControl
                          item={item}
                          own={v.skip.own}
                          cost={p.cost}
                          busy={p.busy}
                          confirm={p.skip.confirm?.itemId === item.id ? p.skip.confirm : null}
                          onAsk={(price) => p.skip.onAsk(item.id, price)}
                          onCancel={p.skip.onCancel}
                          onSkip={(price) => p.skip.onSkip(item, v.skip!.own, price)}
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        {!v.canAdd && <p className="text-label text-text-secondary">{copy.checkInToListen}</p>}
        {v.canAdd && p.cost.kind !== "off" && (
          <div className="flex flex-col gap-1">
            <BalanceLine cost={p.cost} onRetry={p.onRetryCost} />
            {pointsOn && <p className="text-caption text-text-secondary">{copy.restartNote}</p>}
          </div>
        )}
        <div
          role="group"
          aria-label={copy.actionsLabel}
          className="flex gap-1 rounded-xl border border-border bg-ink-tint p-1"
        >
          {v.canAdd && (
            <TabToggle icon="add" open={p.add.open} controls={addId} onToggle={p.add.onToggle} wrap>
              {addShown === null ? (
                copy.addOpen
              ) : (
                <PricedText lead={copy.addPriced} price={addShown} />
              )}
            </TabToggle>
          )}
          {v.canAdd && (
            <TabToggle
              icon="upload"
              open={p.upload.open}
              controls={uploadId}
              onToggle={p.upload.onToggle}
              wrap
            >
              {uploadShown === null ? (
                copy.uploadOpen
              ) : (
                <PricedText lead={copy.uploadPriced} price={uploadShown} />
              )}
            </TabToggle>
          )}
          <TabToggle
            icon="person"
            open={p.mine.open}
            controls={mineId}
            onToggle={p.mine.onToggle}
            mineToggle
          >
            {copy.mineOpen}
          </TabToggle>
        </div>
        {v.canAdd && (
          <div id={addId} hidden={!p.add.open}>
            {p.add.open && (
              <AddSection
                add={p.add}
                busy={p.busy}
                excludeIds={v.queuedTrackIds}
                full={v.full}
                cost={p.cost}
              />
            )}
          </div>
        )}
        {v.canAdd && (
          <div id={uploadId} hidden={!p.upload.open}>
            {p.upload.open && (
              <LoungeUploadForm
                {...p.upload}
                full={v.full}
                price={uploadShown}
                costBlock={uploadBlock}
              />
            )}
          </div>
        )}
        <div id={mineId} hidden={!p.mine.open}>
          {p.mine.open && <MineSection mine={p.mine} busy={p.busy} />}
        </div>
      </section>

      {p.error && (
        <div role="alert" className="text-label text-danger">
          {p.error}
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {p.announce}
      </p>
    </>
  );
}

/** One segment of the Add track / Upload MP3 / My uploads bar: a disclosure toggle; at most one is open. */
function TabToggle(p: {
  icon: IconName;
  open: boolean;
  controls: string;
  onToggle: () => void;
  mineToggle?: boolean;
  /** A priced label wraps instead of being cut at narrow widths. */
  wrap?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={p.open}
      aria-controls={p.controls}
      data-mine-toggle={p.mineToggle || undefined}
      onClick={p.onToggle}
      className={`inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 text-label font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action ${
        p.open
          ? "bg-surface text-text-primary shadow-sm"
          : "text-text-secondary hover:text-text-primary"
      }`}
    >
      <Icon name={p.icon} size={18} />
      <span className={p.wrap ? "break-words text-center leading-tight" : CLIP}>{p.children}</span>
    </button>
  );
}

function AddSection(p: {
  add: LoungePanelViewProps["add"];
  busy: boolean;
  excludeIds: string[];
  full: boolean;
  cost: LoungeCost;
}) {
  const { add } = p;
  const price = expectedPriceOf(p.cost, addPrice);
  if (add.status === "idle" || add.status === "loading") {
    return <p className="text-label text-text-secondary">{pickerCopy.loading}</p>;
  }
  if (add.status === "error") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label text-danger">{pickerCopy.failed}</p>
        <Button variant="tonal" onClick={add.onRetry}>
          {pickerCopy.retry}
        </Button>
      </div>
    );
  }
  return (
    <TrackPicker
      tracks={add.tracks}
      excludeIds={p.excludeIds}
      query={add.query}
      onQuery={add.onQuery}
      onPick={add.onAdd}
      busy={p.busy}
      disabledNote={p.full ? copy.full : (costReason(costCheck(p.cost, addPrice)) ?? undefined)}
      actionLabel={price === null ? copy.addLabel : (t) => copy.addLabelPriced(t, price)}
      meta={(t) => uploadedByText(t.uploadedByName, t.uploadedByDeactivated, t.uploadedAt)}
    />
  );
}

function MineSection(p: { mine: LoungePanelViewProps["mine"]; busy: boolean }) {
  const { mine } = p;
  if (mine.status === "idle" || mine.status === "loading") {
    return <p className="text-label text-text-secondary">{pickerCopy.loading}</p>;
  }
  if (mine.status === "error") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label text-danger">{pickerCopy.failed}</p>
        <Button variant="tonal" onClick={mine.onRetry}>
          {pickerCopy.retry}
        </Button>
      </div>
    );
  }
  const own = ownTracks(mine.tracks);
  if (own.length === 0) return <p className="text-label text-text-secondary">{copy.mineEmpty}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {own.map((t) => (
        <OwnRow
          key={t.id}
          track={t}
          confirming={mine.confirmId === t.id}
          busy={p.busy}
          onAsk={() => mine.onAskDelete(t.id)}
          onCancel={mine.onCancelDelete}
          onDelete={() => mine.onDelete(t.id)}
        />
      ))}
    </ul>
  );
}

/** Escape cancels the confirm and must not close the surrounding modal dialog. */
export function cancelOnEscape(
  e: { key: string; preventDefault(): void; stopPropagation(): void },
  onCancel: () => void,
) {
  if (e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  onCancel();
}

/** Skip on the playing item: free on one's own, "Skip · N cookies" with an inline confirm on another's (PTS-12). */
function SkipControl(p: {
  item: LoungeItemDto;
  own: boolean;
  cost: LoungeCost;
  busy: boolean;
  confirm: { itemId: string; price: number } | null;
  onAsk: (price: number) => void;
  onCancel: () => void;
  onSkip: (price: number | null) => void;
}) {
  const title = p.item.track.title;
  const ctl = skipControl({ cost: p.cost, own: p.own, title });
  const confirming = ctl !== null && ctl.confirm && p.confirm !== null;
  const questionId = useId();
  const noteId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const was = useRef(false);
  // Keep takes focus when the confirm opens; closing it without a skip returns focus to the Skip button.
  useEffect(() => {
    const at = (sel: string) =>
      boxRef.current?.querySelector(sel) as HTMLElement | null | undefined;
    if (confirming) at("[data-skip-keep]")?.focus();
    else if (was.current) at("[data-skip-item-id]")?.focus();
    was.current = confirming;
  }, [confirming]);
  if (ctl === null) return null;
  const check = costCheck(p.cost, skipPrice);
  const reason = ctl.confirm ? costReason(check) : null;
  const spend = p.cost.kind === "on" ? (p.cost.spend ?? 0) : 0;
  const guard = (fn: () => void) => () => {
    if (!p.busy) fn();
  };
  const label =
    ctl.priceShown === null ? ctl.text : <PricedText lead={copy.skip} price={ctl.priceShown} />;
  return (
    <div ref={boxRef} className="contents">
      {confirming && p.confirm ? (
        <div
          role="group"
          aria-labelledby={questionId}
          className="flex basis-full flex-col gap-2"
          onKeyDown={(e) => cancelOnEscape(e, p.onCancel)}
        >
          <p id={questionId} className="break-words text-label">
            {copy.skipConfirm(title, p.confirm.price, spend)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="tonal"
              className="min-h-11"
              aria-disabled={p.busy || !check.ok || undefined}
              onClick={guard(() => {
                if (check.ok) p.onSkip(p.confirm!.price);
              })}
            >
              {copy.skipConfirmGo(p.confirm.price)}
            </Button>
            <Button
              variant="tonal"
              className="min-h-11"
              data-skip-keep
              aria-disabled={p.busy || undefined}
              onClick={guard(p.onCancel)}
            >
              {copy.skipKeep}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Button
            variant="text"
            size="sm"
            className="min-h-11"
            data-skip-item-id={p.item.id}
            aria-label={ctl.aria}
            aria-disabled={p.busy || reason !== null || undefined}
            aria-describedby={reason ? noteId : undefined}
            onClick={guard(() => {
              if (reason !== null) return;
              if (ctl.confirm && ctl.priceShown !== null) p.onAsk(ctl.priceShown);
              else p.onSkip(ctl.send);
            })}
          >
            {label}
          </Button>
          {reason && (
            <p id={noteId} className="basis-full text-caption text-text-secondary">
              {reason}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function OwnRow(p: {
  track: MusicLibraryTrackDto;
  confirming: boolean;
  busy: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const t = p.track;
  const questionId = useId();
  const rowRef = useRef<HTMLLIElement>(null);
  const was = useRef(false);
  // Keep takes focus when the confirm opens; closing it without a delete returns focus to this row's Delete button.
  useEffect(() => {
    const at = (sel: string) =>
      rowRef.current?.querySelector(sel) as HTMLElement | null | undefined;
    if (p.confirming) at("[data-own-keep]")?.focus();
    else if (was.current) at("[data-own-track-id]")?.focus();
    was.current = p.confirming;
  }, [p.confirming]);
  const guard = (fn: () => void) => () => {
    if (!p.busy) fn();
  };
  return (
    <li ref={rowRef} className="flex flex-col gap-1 rounded-lg border border-border px-3 py-1">
      <span className={`text-label ${CLIP}`}>{t.title}</span>
      <Artist artist={t.artist} />
      <span className="break-words text-caption text-text-secondary">
        {uploadedByText(t.uploadedByName, t.uploadedByDeactivated, t.uploadedAt)}
      </span>
      {p.confirming ? (
        <div
          role="group"
          aria-labelledby={questionId}
          className="flex flex-col gap-2"
          onKeyDown={(e) => cancelOnEscape(e, p.onCancel)}
        >
          <p id={questionId} className="break-words text-label">
            {musicCopy.delete.body(t.title)} {copy.deleteQueueNote}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              aria-disabled={p.busy || undefined}
              onClick={guard(p.onDelete)}
            >
              {musicCopy.delete.submit}
            </Button>
            <Button
              variant="tonal"
              data-own-keep
              aria-disabled={p.busy || undefined}
              onClick={guard(p.onCancel)}
            >
              {copy.deleteKeep}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="text"
          data-own-track-id={t.id}
          aria-label={copy.deleteOwnLabel(t.title)}
          aria-disabled={p.busy || undefined}
          className="min-h-11"
          onClick={guard(p.onAsk)}
        >
          {copy.deleteOwn}
        </Button>
      )}
    </li>
  );
}

export type LoungePanelProps = {
  roomId: string;
  /** The shown room's state; renders nothing unless it is a lounge. */
  state: MusicStateDto | null;
  checkedInHere: boolean;
  isAdmin: boolean;
  /** The viewer's member id; null until known or for a super-admin. */
  ownMemberId: string | null;
  loungeApi: LoungeApi;
  musicApi: MusicApi;
  pointsApi: PointsMemberApi;
  refresh: Refresh;
  refreshPresence: () => void;
};

/** The lounge body with its state and actions. It is the `lounge` slot of `MusicPanel`, so it mounts only while open. */
export function LoungePanel(p: LoungePanelProps) {
  const m = useLoungePanel(p);
  const [queueQuery, setQueueQuery] = useState("");
  const { state } = p;
  if (state === null || state.source !== "lounge") return null;
  return (
    <LoungePanelView
      state={state}
      checkedInHere={p.checkedInHere}
      isAdmin={p.isAdmin}
      ownMemberId={p.ownMemberId}
      cost={m.cost}
      onRetryCost={m.reloadCost}
      busy={m.ui.busy}
      error={m.ui.error}
      announce={m.ui.announce}
      onRemove={(id) => void m.actions.remove(p.roomId, state, id)}
      queueSearch={{ query: queueQuery, onQuery: setQueueQuery }}
      headingRef={m.headingRef}
      add={{
        open: m.addOpen,
        onToggle: m.toggleAdd,
        status: m.library.status,
        tracks: m.library.tracks,
        query: m.query,
        onQuery: m.setQuery,
        onAdd: (id) => {
          const t = m.library.tracks.find((x) => x.id === id);
          if (t) void m.actions.add(p.roomId, t, expectedPriceOf(m.cost, addPrice));
        },
        onRetry: m.library.reload,
      }}
      skip={{
        confirm: m.skipConfirm,
        onAsk: (itemId, price) => m.setSkipConfirm({ itemId, price }),
        onCancel: () => m.setSkipConfirm(null),
        onSkip: (item, own, price) => {
          m.setSkipConfirm(null);
          void m.actions.skip(
            p.roomId,
            { id: item.id, title: item.track.title },
            { own, expectedPrice: price },
          );
        },
      }}
      mine={{
        open: m.mineOpen,
        onToggle: m.toggleMine,
        status: m.library.status,
        tracks: m.library.tracks,
        confirmId: m.confirmId,
        onAskDelete: m.setConfirmId,
        onCancelDelete: () => m.setConfirmId(null),
        onDelete: (id) => {
          const t = m.library.tracks.find((x) => x.id === id);
          if (!t) return;
          m.setConfirmId(null);
          void m.actions.deleteOwn(
            t,
            ownTracks(m.library.tracks).map((x) => x.id),
          );
        },
        onRetry: m.library.reload,
      }}
      upload={{
        open: m.uploadOpen,
        onToggle: m.toggleUpload,
        form: m.upload.form,
        error: m.upload.error,
        uploading: m.upload.uploading,
        cancelled: m.upload.cancelled,
        quota: m.library.memberQuota ?? null,
        onPick: m.upload.pick,
        onTitle: m.upload.onTitle,
        onArtist: m.upload.onArtist,
        onLicence: m.upload.onLicence,
        onSubmit: () => void m.upload.submit(),
        onCancel: m.upload.cancel,
      }}
    />
  );
}

/** The map's "Queue (n)" button; renders only for a lounge. */
export function LoungeQueueButton({
  state,
  onOpen,
}: {
  state: MusicStateDto | null;
  onOpen: () => void;
}) {
  if (!state || state.source !== "lounge") return null;
  const n = state.queue.length;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={copy.openLabel(n)}
      onClick={onOpen}
      data-map-lounge-queue
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-border bg-surface px-3 text-label font-semibold text-text-primary shadow-sm hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action"
    >
      <Icon name="library_music" />
      <span>{copy.open(n)}</span>
    </button>
  );
}
