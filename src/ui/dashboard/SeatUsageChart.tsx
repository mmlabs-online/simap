import { useId, useMemo } from "react";
import type { SeatHistoryDto } from "@/lib/dashboard/seat-history";
import {
  CHART,
  hasData,
  niceTicks,
  noDataBefore,
  seriesPath,
  summarizeSeatUsage,
  xAt,
  xTickIndices,
  yAt,
} from "@/lib/dashboard/seat-usage-chart";
import { occupancyPercent } from "@/lib/rooms/occupancy";
import { dashboardCopy as copy } from "../copy/dashboard";
import { formatDayMonth, formatMonth, formatPointsDate } from "../points/history-format";
import { TABLE_CELL, TABLE_HEAD, TABLE_ROW } from "../table";

const u = copy.usage;
const LINE = {
  fill: "none",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

export const scopeName = (dto: SeatHistoryDto): string =>
  dto.scope.kind === "room" ? u.roomOption(dto.scope.roomCode, dto.scope.roomName) : u.allRooms;

function Swatch({ dashed }: { dashed: boolean }) {
  return (
    <svg width="24" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="0"
        y1="4"
        x2="24"
        y2="4"
        strokeWidth={dashed ? 1.5 : 2.5}
        strokeDasharray={dashed ? "6 4" : undefined}
        className={dashed ? "stroke-text-secondary" : "stroke-info"}
      />
    </svg>
  );
}

/** The plot, axes, summary and data table of one ready seat-history response. Pure. */
export function SeatUsageChart({ dto }: { dto: SeatHistoryDto }) {
  const summaryId = useId();
  const v = useMemo(() => {
    const { days } = dto;
    const max = Math.max(0, ...days.filter(hasData).map((d) => d.total));
    const ticks = niceTicks(max);
    const top = ticks[ticks.length - 1]!;
    return {
      ticks,
      top,
      total: seriesPath(days, "total", top),
      assigned: seriesPath(days, "assigned", top),
      xs: xTickIndices(days.length),
      before: noDataBefore(days),
      summary: summarizeSeatUsage(days),
    };
  }, [dto]);
  const { days } = dto;
  const n = days.length;
  const scope = scopeName(dto);
  const beforeIndex = v.before ? days.findIndex((d) => d.day === v.before) : -1;
  const label = (i: number) =>
    dto.range === 365 ? formatMonth(days[i]!.day.slice(0, 7)) : formatDayMonth(days[i]!.day);
  const s = v.summary;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-secondary">
        <span className="flex items-center gap-2">
          <Swatch dashed={false} />
          {u.assigned}
        </span>
        <span className="flex items-center gap-2">
          <Swatch dashed />
          {u.total}
        </span>
      </div>

      <div className="relative pb-6 pl-8">
        <div className="relative">
          <svg
            viewBox={`0 0 ${CHART.w} ${CHART.h}`}
            preserveAspectRatio="none"
            className="block h-48 w-full"
            role="img"
            aria-label={u.chartLabel(dto.range, scope)}
            aria-describedby={summaryId}
          >
            {v.ticks.map((t) => (
              <line
                key={t}
                x1="0"
                x2={CHART.w}
                y1={yAt(t, v.top)}
                y2={yAt(t, v.top)}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
                className="stroke-divider"
              />
            ))}
            {beforeIndex > 0 && (
              <rect
                x="0"
                y="0"
                width={xAt(beforeIndex, n)}
                height={CHART.h}
                className="fill-divider"
                opacity="0.5"
              />
            )}
            <path
              d={v.total}
              {...LINE}
              strokeWidth="1.5"
              strokeDasharray="6 4"
              className="stroke-text-secondary"
            />
            <path d={v.assigned} {...LINE} strokeWidth="2.5" className="stroke-info" />
          </svg>
          {v.ticks.map((t) => (
            <span
              key={t}
              aria-hidden="true"
              className="absolute -left-8 w-7 -translate-y-1/2 text-right text-caption text-text-secondary"
              style={{ top: `${(yAt(t, v.top) / CHART.h) * 100}%` }}
            >
              {t}
            </span>
          ))}
        </div>
        {v.xs.map((i, k) => (
          <span
            key={i}
            aria-hidden="true"
            className={[
              "absolute bottom-0 whitespace-nowrap text-caption text-text-secondary",
              k === 0 ? "" : k === v.xs.length - 1 ? "-translate-x-full" : "-translate-x-1/2",
            ].join(" ")}
            style={{ left: `calc(2rem + (100% - 2rem) * ${n > 1 ? i / (n - 1) : 0.5})` }}
          >
            {label(i)}
          </span>
        ))}
      </div>

      {v.before && (
        <p className="text-caption text-text-secondary">
          {u.noDataBefore(formatPointsDate(v.before))}
        </p>
      )}
      {s && (
        <p id={summaryId} className="text-label text-text-primary">
          {u.summary({
            range: dto.range,
            scope,
            last: formatPointsDate(s.last.day),
            lastAssigned: s.last.assigned,
            lastTotal: s.last.total,
            percent: occupancyPercent(s.last.assigned, s.last.total),
            peak: s.peak.assigned,
            peakDay: formatPointsDate(s.peak.day),
          })}
          {dto.scope.kind === "room" && s.disabledDays > 0 && ` ${u.disabledDays(s.disabledDays)}`}
        </p>
      )}

      <details>
        <summary className="cursor-pointer text-label text-text-secondary">{u.tableToggle}</summary>
        <div className="mt-2 max-h-80 overflow-y-auto" tabIndex={0} aria-label={u.tableCaption}>
          <table className="w-full border-collapse">
            <caption className="sr-only">{u.tableCaption}</caption>
            <thead>
              <tr className={TABLE_ROW}>
                <th scope="col" className={TABLE_HEAD}>
                  {u.columns.day}
                </th>
                <th scope="col" className={TABLE_HEAD}>
                  {u.columns.assigned}
                </th>
                <th scope="col" className={TABLE_HEAD}>
                  {u.columns.total}
                </th>
                <th scope="col" className={TABLE_HEAD}>
                  {u.columns.rate}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day} className={TABLE_ROW}>
                  <td className={TABLE_CELL}>{formatPointsDate(d.day)}</td>
                  {d.disabled ? (
                    <td colSpan={3} className={TABLE_CELL}>
                      {u.disabledCell}
                    </td>
                  ) : d.total === null || d.assigned === null ? (
                    <td colSpan={3} className={TABLE_CELL}>
                      {u.noDataCell}
                    </td>
                  ) : (
                    <>
                      <td className={TABLE_CELL}>{d.assigned}</td>
                      <td className={TABLE_CELL}>{d.total}</td>
                      <td className={TABLE_CELL}>
                        {copy.percent(occupancyPercent(d.assigned, d.total))}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
