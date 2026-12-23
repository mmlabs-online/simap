import {
  EVENT_RANKING_BOARDS,
  RANKING_BOARDS,
  type AnyRankingBoard,
  type RankingBoardSet,
  type RankingDto,
} from "@/lib/points/ranking";
import { apiErrorMessage } from "../copy/api";
import { rankingCopy } from "../copy/ranking";
import { ChatAvatar } from "../checkin/ChatAvatar";
import type { Atlas } from "../roomlayout/loadAtlas";
import { Button } from "../Button";
import { Card } from "../Card";
import { CookieIcon } from "../CookieIcon";
import type { PointsGate } from "./points-gate-state";

export type RankingBoardState = {
  status: "loading" | "error" | "ready";
  data: RankingDto | null;
  errorCode: string | null;
  onRetry: () => void;
};

export type RankingViewProps = {
  gate: PointsGate;
  /** The normal or the event board set (D241); null while it is not known which one applies. */
  boards: RankingBoardSet<RankingBoardState> | null;
  /** Reading which set applies failed. */
  modeError?: { errorCode: string; onRetry: () => void };
  atlas: Atlas | null;
  /** The member's profile photo URL, or null; absent = the pixel head everywhere (D227). */
  photoUrl?: (memberId: string) => string | null;
};

/**
 * Podium places by list position (0 = first): grid column, pedestal height and avatar size. The DOM keeps rank order
 * for screen readers; the grid shows 2nd, 1st, 3rd from left to right.
 */
const PODIUM = [
  { col: "col-start-2", pedestal: "h-24", head: 56 },
  { col: "col-start-1", pedestal: "h-20", head: 48 },
  { col: "col-start-3", pedestal: "h-16", head: 48 },
] as const;

/** Medal colours by rank (ties share a rank, so two members can both get gold). */
const MEDAL: Record<number, { ring: string; block: string }> = {
  1: { ring: "ring-warning", block: "bg-warning-tint text-warning" },
  2: { ring: "ring-info", block: "bg-info-tint text-info" },
  3: { ring: "ring-success", block: "bg-success-tint text-success" },
};

/** The first three list positions stand on the podium. */
const onPodium = (pos: number) => PODIUM.length - pos > 0;

function Crown() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 fill-current">
      <path d="M3 18h18v2H3zM3 7l5 4 4-6 4 6 5-4-2 9H5z" />
    </svg>
  );
}

/** One of the first three: head, name and cookies above a pedestal with a crown and the rank (1st, 2nd, 3rd). */
function PodiumItem(p: {
  item: RankingDto["items"][number];
  pos: number;
  atlas: Atlas | null;
  photoUrl?: (memberId: string) => string | null;
}) {
  const { item: i } = p;
  const place = PODIUM[p.pos]!;
  const medal = MEDAL[i.rank] ?? {
    ring: "ring-border-strong",
    block: "bg-tile text-text-secondary",
  };
  return (
    <li
      aria-current={i.isMe ? "true" : undefined}
      className={`${place.col} row-start-1 flex min-w-0 flex-col items-center justify-end gap-1 pt-2`}
    >
      <span className={`rounded-full bg-surface ring-2 ${medal.ring}`}>
        <ChatAvatar
          photoUrl={p.photoUrl?.(i.memberId) ?? null}
          atlas={p.atlas}
          character={i.character}
          size={place.head}
        />
      </span>
      <span
        className={`w-full truncate text-center text-label text-text-primary ${i.isMe ? "font-bold" : "font-semibold"}`}
      >
        {i.displayName}
        {i.isMe && <span> {rankingCopy.you}</span>}
      </span>
      <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-label font-semibold text-text-primary">
        <CookieIcon className="shrink-0" />
        <span aria-hidden="true">{rankingCopy.podiumPoints(i.points)}</span>
        <span className="sr-only">{rankingCopy.points(i.points)}</span>
      </span>
      <span
        className={`mt-1 flex w-full flex-col items-center justify-center rounded-t-lg ${place.pedestal} ${medal.block}`}
      >
        <Crown />
        <span className="sr-only">{rankingCopy.rankLabel(i.rank)}</span>
        <span aria-hidden="true" className="font-bold leading-none">
          <span className="text-title">{i.rank}</span>
          <span className="text-caption uppercase">{rankingCopy.ordinalSuffix(i.rank)}</span>
        </span>
      </span>
    </li>
  );
}

/** One board: title, subtitle, week line, podium for the first three, the rest as rows, and the caller's own rank. */
function BoardCard(p: {
  board: AnyRankingBoard;
  state: RankingBoardState;
  loading: boolean;
  atlas: Atlas | null;
  photoUrl?: (memberId: string) => string | null;
}) {
  const copy = rankingCopy.boards[p.board];
  const titleId = `ranking-${p.board}-title`;
  const { state } = p;
  const data =
    !p.loading && state.status === "ready" && state.data?.board === p.board ? state.data : null;
  const own = data?.own ?? null;
  const ownInTop = data?.items.some((i) => i.isMe) ?? false;
  return (
    <Card className="min-w-0 p-4">
      <div className="flex min-w-0 flex-col gap-3" aria-busy={p.loading}>
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-subtitle text-text-primary">
            <span lang="vi">{copy.title}</span>
          </h2>
          <p className="text-caption text-text-secondary">{copy.subtitle}</p>
          {data?.weekStart && (
            <p className="text-caption text-text-secondary">
              {rankingCopy.weekLabel(data.weekStart)} {rankingCopy.zone}
            </p>
          )}
        </div>
        {p.loading && state.status !== "error" && (
          <div className="h-32 animate-pulse rounded-md bg-tile" />
        )}
        {!p.loading && state.status === "error" && (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(state.errorCode ?? "internal")}
            </p>
            <Button variant="tonal" size="sm" onClick={state.onRetry}>
              {rankingCopy.retry}
            </Button>
          </div>
        )}
        {data &&
          (data.items.length === 0 ? (
            <p className="text-label text-text-secondary">{copy.empty}</p>
          ) : (
            <ol aria-labelledby={titleId} className="grid min-w-0 grid-cols-3 gap-2">
              {data.items.map((i, pos) =>
                onPodium(pos) ? (
                  <PodiumItem
                    key={`${i.rank}-${i.displayName}-${i.points}-${i.isMe}`}
                    item={i}
                    pos={pos}
                    atlas={p.atlas}
                    photoUrl={p.photoUrl}
                  />
                ) : (
                  <li
                    key={`${i.rank}-${i.displayName}-${i.points}-${i.isMe}`}
                    aria-current={i.isMe ? "true" : undefined}
                    className={`col-span-3 flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2 ${
                      i.isMe
                        ? "border-border-strong bg-surface font-semibold shadow-sm"
                        : "border-transparent bg-tile"
                    }`}
                  >
                    <span className="w-6 shrink-0 text-right font-mono text-label text-text-secondary">
                      <span className="sr-only">{rankingCopy.rankLabel(i.rank)}</span>
                      <span aria-hidden="true">{i.rank}</span>
                    </span>
                    <ChatAvatar
                      photoUrl={p.photoUrl?.(i.memberId) ?? null}
                      atlas={p.atlas}
                      character={i.character}
                    />
                    <span className="min-w-0 flex-1 truncate text-label text-text-primary">
                      {i.displayName}
                      {i.isMe && <span> {rankingCopy.you}</span>}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-label text-text-primary">
                      <CookieIcon className="shrink-0" />
                      <span aria-hidden="true">{rankingCopy.podiumPoints(i.points)}</span>
                      <span className="sr-only">{rankingCopy.points(i.points)}</span>
                    </span>
                  </li>
                ),
              )}
            </ol>
          ))}
        {data && own && !ownInTop && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 py-2 text-label font-semibold text-text-primary shadow-sm"
          >
            {own.rank !== null && <CookieIcon className="shrink-0" />}
            {own.rank === null ? rankingCopy.notRanked : rankingCopy.yourRank(own.rank, own.points)}
          </p>
        )}
      </div>
    </Card>
  );
}

/**
 * The cookie boards page body, side by side on wide screens: richest, top earners and top spenders, or the two event
 * boards. Pure.
 */
export function RankingView(p: RankingViewProps) {
  const heading = (
    <h1 id="ranking-title" className="text-display text-text-primary">
      {rankingCopy.title}
    </h1>
  );
  if (p.gate === "off") {
    return (
      <div className="page-content flex flex-col gap-4">
        {heading}
        <Card className="flex flex-col gap-1 p-4">
          <h2 className="text-title text-text-primary">{rankingCopy.off.title}</h2>
          <p className="text-body text-text-secondary">{rankingCopy.off.body}</p>
        </Card>
      </div>
    );
  }
  if (p.boards === null) {
    return (
      <div className="page-content flex flex-col gap-4">
        {heading}
        {p.modeError ? (
          <Card className="flex flex-col items-start gap-3 p-4">
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(p.modeError.errorCode)}
            </p>
            <Button variant="tonal" size="sm" onClick={p.modeError.onRetry}>
              {rankingCopy.retry}
            </Button>
          </Card>
        ) : (
          <Card className="p-4">
            <div aria-busy="true" className="h-32 animate-pulse rounded-md bg-tile">
              <span className="sr-only">{rankingCopy.loading}</span>
            </div>
          </Card>
        )}
      </div>
    );
  }
  const boards = p.boards as Record<AnyRankingBoard, RankingBoardState>;
  const event = "eventRichest" in p.boards;
  const list: readonly AnyRankingBoard[] = event ? EVENT_RANKING_BOARDS : RANKING_BOARDS;
  return (
    <div className="page-content flex flex-col gap-4">
      {heading}
      <div className={`grid grid-cols-1 gap-4 ${event ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
        {list.map((b) => (
          <BoardCard
            key={b}
            board={b}
            state={boards[b]}
            loading={p.gate === "unknown" || boards[b].status === "loading"}
            atlas={p.atlas}
            photoUrl={p.photoUrl}
          />
        ))}
      </div>
    </div>
  );
}
