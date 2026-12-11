import { useId } from "react";
import { formatUsage, usedPercent } from "@/lib/music/format";
import type { MusicLibraryDto, MusicLibraryTrackDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import { Button } from "../Button";
import { Card } from "../Card";
import { TabBar } from "../TabBar";
import { storageLevel, tabCounts, visibleTracks, type MusicFilter } from "./music-state";
import { TrackCard } from "./TrackCard";

export type MusicViewState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | { status: "ready"; library: MusicLibraryDto };

export type MusicViewProps = {
  access: "ok" | "forbidden";
  state: MusicViewState;
  filter: MusicFilter;
  /** Live-region text ("Track uploaded."). */
  status: string | null;
  onFilter: (filter: MusicFilter) => void;
  onRetry: () => void;
  onUpload: () => void;
  /** The track whose row action is running; all row actions are disabled meanwhile. */
  pendingId: string | null;
  onRename: (track: MusicLibraryTrackDto) => void;
  onToggleHidden: (track: MusicLibraryTrackDto) => void;
  onDelete: (track: MusicLibraryTrackDto) => void;
  /** Show only member uploads (within the Shown or Hidden tab). */
  memberOnly: boolean;
  onMemberOnly: (on: boolean) => void;
};

/** The Music page body. Pure: data and handlers come from props. */
export function MusicView(props: MusicViewProps) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-caption text-text-secondary">{musicCopy.eyebrow}</p>
        <h1 className="text-display text-text-primary">{musicCopy.title}</h1>
        <p className="text-body text-text-secondary">{musicCopy.subtitle}</p>
      </div>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {musicCopy.noAccess}
          </p>
        </Card>
      ) : (
        <Body {...props} />
      )}
    </div>
  );
}

function Body(props: MusicViewProps) {
  const { state } = props;
  if (state.status === "loading") {
    return (
      <Card className="p-6">
        <p aria-busy="true" className="text-label text-text-secondary">
          {musicCopy.loading}
        </p>
      </Card>
    );
  }
  if (state.status === "error") {
    return (
      <Card className="flex flex-col items-start gap-4 p-6">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(state.errorCode)}
        </p>
        <Button variant="tonal" onClick={props.onRetry}>
          {musicCopy.retry}
        </Button>
      </Card>
    );
  }
  return <Ready {...props} library={state.library} />;
}

function Ready({
  library,
  filter,
  status,
  onFilter,
  onUpload,
  pendingId,
  onRename,
  onToggleHidden,
  onDelete,
  memberOnly,
  onMemberOnly,
}: MusicViewProps & { library: MusicLibraryDto }) {
  const id = useId();
  const usage = formatUsage(library.usedBytes, library.limitBytes);
  const percent = usedPercent(library.usedBytes, library.limitBytes);
  const level = storageLevel(library.usedBytes, library.limitBytes);
  const counts = tabCounts(library.tracks, memberOnly);
  const tracks = visibleTracks(library.tracks, filter, memberOnly);
  const full = level === "full";
  const usedText = musicCopy.storage.used(usage.usedMb, usage.limit);
  const noteId = `${id}-note`;
  const tabId = (f: MusicFilter) => `${id}-tab-${f}`;
  const panelId = (f: MusicFilter) => `${id}-panel-${f}`;
  return (
    <>
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-label font-semibold text-text-primary">{musicCopy.storage.label}</p>
            <div
              role="progressbar"
              aria-label={musicCopy.storage.label}
              aria-valuemin={0}
              aria-valuemax={library.limitBytes}
              aria-valuenow={Math.min(library.usedBytes, library.limitBytes)}
              aria-valuetext={usedText}
              className="h-2 w-full overflow-hidden rounded-full bg-divider"
            >
              <div
                className={`h-full rounded-full ${level === "ok" ? "bg-workspace-action" : "bg-danger"}`}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="text-caption text-text-secondary">{usedText}</p>
            {level !== "ok" && (
              <p id={noteId} className="text-caption font-semibold text-danger">
                {full ? musicCopy.storage.full : musicCopy.storage.near}
              </p>
            )}
          </div>
          <Button
            icon="upload"
            disabled={full}
            aria-describedby={full ? noteId : undefined}
            onClick={onUpload}
          >
            {musicCopy.upload.open}
          </Button>
        </div>
      </Card>

      <p role="status" aria-live="polite" className="text-label text-text-secondary empty:hidden">
        {status}
      </p>

      <TabBar<MusicFilter>
        variant="pill"
        ariaLabel={musicCopy.tabs.label}
        active={filter}
        onSelect={onFilter}
        tabIdOf={tabId}
        panelIdOf={panelId}
        tabs={(["shown", "hidden"] as const).map((f) => ({
          id: f,
          label: musicCopy.tabs[f],
          count: counts[f],
          countLabel: musicCopy.tabs.count(counts[f]),
        }))}
      />
      <label className="flex w-fit items-center gap-2 text-label text-text-primary">
        <input
          type="checkbox"
          checked={memberOnly}
          onChange={(e) => onMemberOnly(e.target.checked)}
          className="size-4"
        />
        {musicCopy.list.memberFilterLabel}
      </label>
      <p className="text-caption text-text-secondary">{musicCopy.rows.hiddenCaption}</p>
      <div
        role="tabpanel"
        id={panelId(filter)}
        aria-labelledby={tabId(filter)}
        tabIndex={-1}
        data-music-list=""
        className="outline-none"
      >
        {tracks.length === 0 ? (
          <Card className="px-6 py-12 text-center">
            <p className="text-label text-text-secondary">
              {memberOnly
                ? musicCopy.list.emptyMembers
                : filter === "shown"
                  ? musicCopy.list.emptyShown
                  : musicCopy.list.emptyHidden}
            </p>
          </Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {tracks.map((t) => (
              <TrackCard
                key={t.id}
                track={t}
                pending={pendingId !== null}
                onRename={onRename}
                onToggleHidden={onToggleHidden}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
