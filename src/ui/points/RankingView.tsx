import { RANKING_BOARDS, type RankingBoard, type RankingDto } from "@/lib/points/ranking";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { rankingCopy } from "../copy/ranking";
import { PixelHead } from "../checkin/PixelHead";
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
  boards: Record<RankingBoard, RankingBoardState>;
  atlas: Atlas | null;
};

/** One board: title, subtitle, week line, top 10 and the caller's own rank. */
function BoardCard(p: {
  board: RankingBoard;
  state: RankingBoardState;
  loading: boolean;
  atlas: Atlas | null;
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
            <ol aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2">
              {data.items.map((i) => (
                <li
                  key={`${i.rank}-${i.displayName}-${i.points}-${i.isMe}`}
                  aria-current={i.isMe ? "true" : undefined}
                  className={`flex min-w-0 items-center gap-3 rounded-md px-2 py-1 ${i.isMe ? "bg-tile font-semibold" : ""}`}
                >
                  <span className="w-8 shrink-0 text-right font-mono text-label text-text-secondary">
                    <span className="sr-only">{rankingCopy.rankLabel(i.rank)}</span>
                    <span aria-hidden="true">{i.rank}</span>
                  </span>
                  <PixelHead atlas={p.atlas} character={i.character} />
                  <span className="min-w-0 flex-1 truncate text-label text-text-primary">
                    {i.displayName}
                    {i.isMe && <span> {rankingCopy.you}</span>}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-mono text-label text-text-primary">
                    <CookieIcon className="shrink-0" />
                    {rankingCopy.points(i.points)}
                  </span>
                </li>
              ))}
            </ol>
          ))}
        {data && own && !ownInTop && (
          <p
            role="status"
            className="flex items-center gap-1 text-label font-semibold text-text-primary"
          >
            {own.rank !== null && <CookieIcon className="shrink-0" />}
            {own.rank === null ? rankingCopy.notRanked : rankingCopy.yourRank(own.rank, own.points)}
          </p>
        )}
      </div>
    </Card>
  );
}

/** The cookie boards page body: richest, top earners and top spenders, side by side on wide screens. Pure. */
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
  return (
    <div className="page-content flex flex-col gap-4">
      {heading}
      <p className="text-caption text-text-secondary">{pointsCopy.tab.notEvaluated}</p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {RANKING_BOARDS.map((b) => (
          <BoardCard
            key={b}
            board={b}
            state={p.boards[b]}
            loading={p.gate === "unknown" || p.boards[b].status === "loading"}
            atlas={p.atlas}
          />
        ))}
      </div>
    </div>
  );
}
