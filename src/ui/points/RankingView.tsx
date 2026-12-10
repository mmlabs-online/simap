import type { RankingDto, RankingWhich } from "@/lib/points/ranking";
import { apiErrorMessage } from "../copy/api";
import { pointsCopy } from "../copy/points";
import { rankingCopy } from "../copy/ranking";
import { PixelHead } from "../checkin/PixelHead";
import type { Atlas } from "../roomlayout/loadAtlas";
import { Button } from "../Button";
import { Card } from "../Card";
import { CookieIcon } from "../CookieIcon";
import type { PointsGate } from "./points-gate-state";

export type RankingViewProps = {
  gate: PointsGate;
  which: RankingWhich;
  onWhich: (which: RankingWhich) => void;
  status: "loading" | "error" | "ready";
  data: RankingDto | null;
  errorCode: string | null;
  onRetry: () => void;
  atlas: Atlas | null;
};

const WHICH: RankingWhich[] = ["current", "previous"];

/** The monthly ranking page body: month toggle, top 10, the caller's own rank. Pure. */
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
  const loading =
    p.gate === "unknown" || p.status === "loading" || (p.data !== null && p.data.which !== p.which);
  const data = !loading && p.status === "ready" ? p.data : null;
  const own = data?.own ?? null;
  const ownInTop = data?.items.some((i) => i.isMe) ?? false;
  return (
    <div className="page-content flex flex-col gap-4" aria-busy={loading}>
      {heading}
      <p className="text-caption text-text-secondary">{pointsCopy.tab.notEvaluated}</p>
      <div role="group" aria-label={rankingCopy.toggleLabel} className="flex flex-wrap gap-2">
        {WHICH.map((w) => (
          <Button
            key={w}
            type="button"
            size="sm"
            variant={p.which === w ? "filled" : "tonal"}
            aria-pressed={p.which === w}
            onClick={() => p.onWhich(w)}
          >
            {rankingCopy[w]}
          </Button>
        ))}
      </div>
      {loading && p.status !== "error" && (
        <Card className="h-48 animate-pulse">
          <div aria-busy="true" className="h-full" />
        </Card>
      )}
      {!loading && p.status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(p.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={p.onRetry}>
            {rankingCopy.retry}
          </Button>
        </Card>
      )}
      {data && (
        <Card className="flex min-w-0 flex-col gap-3 p-4">
          <h2 id="ranking-list-title" className="text-subtitle text-text-primary">
            {rankingCopy.monthLabel(data.month)} {rankingCopy.zone}
          </h2>
          {data.items.length === 0 ? (
            <p className="text-label text-text-secondary">
              {p.which === "current" ? rankingCopy.empty : rankingCopy.emptyPrevious}
            </p>
          ) : (
            <ol aria-labelledby="ranking-list-title" className="flex min-w-0 flex-col gap-2">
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
          )}
          {own && !ownInTop && (
            <p
              role="status"
              className="flex items-center gap-1 text-label font-semibold text-text-primary"
            >
              {own.rank !== null && <CookieIcon className="shrink-0" />}
              {own.rank === null
                ? rankingCopy.notRanked
                : rankingCopy.yourRank(own.rank, own.points)}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
