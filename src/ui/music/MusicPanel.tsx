"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { panelControls } from "@/lib/music/panel";
import { MUSIC_LIMITS, type MusicLibraryTrackDto, type MusicStateDto } from "@/lib/music/types";
import { Button, IconButton } from "../Button";
import { CLIP } from "../clip";
import { musicCopy } from "../copy/music";
import type { JukeboxApi } from "./jukebox-api";
import type { MusicApi } from "./music-api";
import type { Refresh } from "./music-panel-actions";
import type { TrackLibraryStatus } from "./useTrackLibrary";
import { TrackPicker } from "./TrackPicker";
import { useMusicPanel } from "./useMusicPanel";

const copy = musicCopy.panel;
const pickerCopy = musicCopy.picker;

export type MusicPanelViewProps = {
  open: boolean;
  /** Null while the first read is pending. */
  state: MusicStateDto | null;
  /** A display gate only: the server enforces Admin. */
  isAdmin: boolean;
  busy: boolean;
  error: string | null;
  notice: string | null;
  announce: string;
  onClose: () => void;
  onToggle: () => void;
  onSkip: () => void;
  onPick: (trackId: string) => void;
  onRemove: (trackId: string) => void;
  onMove: (index: number, delta: number) => void;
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
  headingRef?: RefObject<HTMLHeadingElement | null>;
  /** The lounge body (PRE-15). When set and the state is a lounge, it replaces the jukebox body and the title. */
  lounge?: ReactNode;
};

const Artist = ({ artist }: { artist: string | null }) => (
  <span className={`text-caption text-text-secondary ${CLIP}`}>
    {artist ?? musicCopy.list.noArtist}
  </span>
);

/** The jukebox panel: now playing and the playlist for everyone, the controls and the editor for an Admin. */
export function MusicPanelView(p: MusicPanelViewProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);
  const titleId = useId();
  const listId = useId();
  const addId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!p.open || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      const target =
        previous && previous.isConnected && previous !== document.body
          ? previous
          : document.querySelector<HTMLElement>("[data-map-jukebox]");
      target?.focus?.();
    };
  }, [p.open]);

  if (!p.open) return null;

  const s = p.state;
  const loungeBody = s !== null && s.source === "lounge" ? (p.lounge ?? null) : null;
  const usable = s !== null && s.source === "jukebox" && s.hasJukebox;
  const controls = s && usable ? panelControls(s) : null;
  const admin = p.isAdmin && controls !== null && s !== null;
  const guard = (fn: () => void) => () => {
    if (!p.busy) fn();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        p.onClose();
      }}
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        if (pressedOnScrim.current && e.target === e.currentTarget) p.onClose();
        pressedOnScrim.current = false;
      }}
      className="m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-md overflow-hidden lg:max-w-3xl rounded-2xl bg-surface p-0 text-text-primary shadow-dialog"
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex flex-none items-center justify-between gap-2 px-6 pt-4 pb-2">
          <h2 id={titleId} className="text-subtitle text-text-primary">
            {loungeBody ? musicCopy.lounge.title : copy.title}
          </h2>
          <IconButton icon="close" label={copy.close} onClick={p.onClose} />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6">
          {s === null && <p className="text-label text-text-secondary">{copy.loading}</p>}
          {loungeBody}
          {s !== null && !usable && !loungeBody && (
            <p className="text-label text-text-secondary">
              {s.source !== "jukebox" ? copy.lounge : copy.noJukebox}
            </p>
          )}

          {s !== null && usable && !loungeBody && (
            <>
              <section aria-label={copy.nowPlaying} className="flex flex-col gap-1">
                <h3 className="text-caption text-text-secondary">{copy.nowPlaying}</h3>
                {s.track ? (
                  <>
                    <p className={`text-body font-semibold ${CLIP}`}>{s.track.title}</p>
                    <Artist artist={s.track.artist} />
                  </>
                ) : (
                  <p className="text-label text-text-secondary">{copy.nothingPlaying}</p>
                )}
                <p className="text-label">{copy.status[s.status]}</p>
              </section>

              {admin && controls && (
                <MusicAdminControls
                  controls={controls}
                  busy={p.busy}
                  onToggle={guard(p.onToggle)}
                  onSkip={guard(p.onSkip)}
                />
              )}

              <section aria-labelledby={listId} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3
                    id={listId}
                    ref={p.headingRef}
                    tabIndex={-1}
                    className="text-label font-semibold outline-none"
                  >
                    {copy.playlist}
                  </h3>
                  {admin && (
                    <span className="text-caption text-text-secondary">
                      {copy.count(s.playlist.length, MUSIC_LIMITS.playlistMax)}
                    </span>
                  )}
                </div>
                {s.playlist.length === 0 ? (
                  <p className="text-label text-text-secondary">{copy.emptyPlaylist}</p>
                ) : (
                  <ol className="flex flex-col gap-1">
                    {s.playlist.map((t, i) => {
                      const current = t.id === controls?.currentId;
                      return (
                        <li
                          key={t.id}
                          aria-current={current ? "true" : undefined}
                          className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1 ${
                            current ? "border-border-strong bg-workspace-hover" : "border-border"
                          }`}
                        >
                          <span className="flex min-w-0 flex-1 basis-40 flex-col">
                            <span className={`text-label ${CLIP}`}>{t.title}</span>
                            <Artist artist={t.artist} />
                            {current && (
                              <span className="text-caption font-semibold">
                                {copy.status[s.status]}
                              </span>
                            )}
                          </span>
                          {admin && (
                            <span className="flex flex-none items-center gap-1">
                              {!current && (
                                <Button
                                  variant="text"
                                  aria-label={copy.playNow(t.title)}
                                  aria-disabled={p.busy || undefined}
                                  onClick={guard(() => p.onPick(t.id))}
                                >
                                  {copy.play}
                                </Button>
                              )}
                              <IconButton
                                icon="arrow_upward"
                                label={copy.moveUp(t.title, i + 1, s.playlist.length)}
                                aria-disabled={p.busy || i === 0 || undefined}
                                onClick={guard(() => p.onMove(i, -1))}
                              />
                              <IconButton
                                icon="arrow_downward"
                                label={copy.moveDown(t.title, i + 1, s.playlist.length)}
                                aria-disabled={p.busy || i === s.playlist.length - 1 || undefined}
                                onClick={guard(() => p.onMove(i, 1))}
                              />
                              <Button
                                variant="text"
                                data-remove-track={t.id}
                                aria-label={copy.remove(t.title)}
                                aria-disabled={p.busy || undefined}
                                onClick={guard(() => p.onRemove(t.id))}
                              >
                                {copy.removeText}
                              </Button>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              {admin && controls && (
                <section className="flex flex-col gap-2">
                  <Button
                    variant="tonal"
                    icon="add"
                    aria-expanded={p.add.open}
                    aria-controls={addId}
                    onClick={p.add.onToggle}
                  >
                    {p.add.open ? copy.addClose : copy.addOpen}
                  </Button>
                  <div id={addId} hidden={!p.add.open}>
                    {p.add.open && (
                      <AddSection
                        add={p.add}
                        busy={p.busy}
                        excludeIds={s.playlist.map((t) => t.id)}
                        full={controls.full}
                      />
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {p.notice && (
            <p role="status" className="text-label text-text-secondary">
              {p.notice}
            </p>
          )}
          {p.error && (
            <div role="alert" className="text-label text-danger">
              {p.error}
            </div>
          )}
          <p className="sr-only" aria-live="polite">
            {p.announce}
          </p>
        </div>
      </div>
    </dialog>
  );
}

/** Play or pause and skip. Rendered only for an Admin. */
function MusicAdminControls(p: {
  controls: ReturnType<typeof panelControls>;
  busy: boolean;
  onToggle: () => void;
  onSkip: () => void;
}) {
  return (
    <div role="group" aria-label={copy.controls} className="flex flex-wrap gap-2">
      <Button aria-disabled={p.busy || undefined} onClick={p.onToggle}>
        {p.controls.toggle === "pause" ? copy.pause : copy.play}
      </Button>
      <Button
        variant="tonal"
        aria-disabled={p.busy || !p.controls.canSkip || undefined}
        onClick={() => {
          if (p.controls.canSkip) p.onSkip();
        }}
      >
        {copy.skip}
      </Button>
    </div>
  );
}

function AddSection(p: {
  add: MusicPanelViewProps["add"];
  busy: boolean;
  excludeIds: string[];
  full: boolean;
}) {
  const { add } = p;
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
      disabledNote={p.full ? copy.full : undefined}
      actionLabel={copy.addLabel}
    />
  );
}

export type MusicPanelProps = {
  open: boolean;
  roomId: string;
  state: MusicStateDto | null;
  isAdmin: boolean;
  jukeboxApi: JukeboxApi;
  musicApi: MusicApi;
  refresh: Refresh;
  onClose: () => void;
  lounge?: ReactNode;
};

function OpenMusicPanel(p: Omit<MusicPanelProps, "open">) {
  const m = useMusicPanel(p);
  const { state } = p;
  return (
    <MusicPanelView
      open
      state={state}
      isAdmin={p.isAdmin}
      busy={m.ui.busy}
      error={m.ui.error}
      notice={m.ui.notice}
      announce={m.ui.announce}
      onClose={p.onClose}
      onToggle={() => state && void m.actions.toggle(state)}
      onSkip={() => state && void m.actions.skip(state)}
      onPick={(id) => state && void m.actions.pick(state, id)}
      onRemove={(id) => state && void m.remove(state, id)}
      onMove={(i, d) => state && void m.actions.move(state, i, d)}
      headingRef={m.headingRef}
      lounge={p.lounge}
      add={{
        open: m.addOpen,
        onToggle: m.toggleAdd,
        status: m.library.status,
        tracks: m.library.tracks,
        query: m.query,
        onQuery: m.setQuery,
        onAdd: (id) => state && void m.actions.add(state, id),
        onRetry: m.library.reload,
      }}
    />
  );
}

/** The panel with its state and actions; mounts only while open so its search and notices reset on close. */
export function MusicPanel({ open, ...rest }: MusicPanelProps) {
  return open ? <OpenMusicPanel {...rest} /> : null;
}
