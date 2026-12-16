import type { SeatHistoryDay } from "@/lib/dashboard/seat-history";

/** The SVG viewBox of the plot. */
export const CHART = { w: 1000, h: 200 } as const;
const INSET = 4;

type DataDay = SeatHistoryDay & { total: number; assigned: number };

/** A day with numbers that count: not null, and not a disabled room day. */
export const hasData = (d: SeatHistoryDay): d is DataDay =>
  d.total !== null && d.assigned !== null && !d.disabled;

/** Integer ticks from 0 (steps 1, 2, 5 x 10^k), at most `maxTicks`, the last one >= max. */
export function niceTicks(max: number, maxTicks = 5): number[] {
  if (!(max > 0)) return [0, 1];
  let step = 1;
  for (let mag = 1; ; mag *= 10) {
    const found = [1, 2, 5].map((m) => m * mag).find((s) => Math.ceil(max / s) + 1 <= maxTicks);
    if (found) {
      step = found;
      break;
    }
  }
  const ticks: number[] = [];
  for (let v = 0; v < max + step; v += step) {
    ticks.push(v);
    if (v >= max) break;
  }
  return ticks;
}

export const xAt = (i: number, n: number): number =>
  n <= 1 ? CHART.w / 2 : (i / (n - 1)) * CHART.w;

/** y of a value; 0 sits at the bottom and `top` at the top, both inset so a line there is not clipped. */
export const yAt = (v: number, top: number): number =>
  CHART.h - INSET - (top > 0 ? v / top : 0) * (CHART.h - 2 * INSET);

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Path of one series. Null and disabled days are gaps; each run of data days is one subpath. */
export function seriesPath(
  days: readonly SeatHistoryDay[],
  key: "assigned" | "total",
  top: number,
): string {
  const n = days.length;
  let out = "";
  let run: string[] = [];
  const flush = () => {
    if (run.length === 1) run.push(run[0]!);
    if (run.length) out += `${out ? " " : ""}M${run.join(" L")}`;
    run = [];
  };
  days.forEach((d, i) => {
    const v = d[key];
    if (v === null || d.disabled) return flush();
    run.push(`${r1(xAt(i, n))} ${r1(yAt(v, top))}`);
  });
  flush();
  return out;
}

/** Indices of about `count` evenly spaced x labels; first and last included, unique. */
export function xTickIndices(n: number, count = 5): number[] {
  if (n <= count) return Array.from({ length: n }, (_, i) => i);
  const set = new Set<number>();
  for (let k = 0; k < count; k++) set.add(Math.round((k * (n - 1)) / (count - 1)));
  return [...set];
}

/** The first day with data when the range starts with no-data days; otherwise null. */
export function noDataBefore(days: readonly SeatHistoryDay[]): string | null {
  if (!days.length || days[0]!.total !== null) return null;
  return days.find((d) => d.total !== null)?.day ?? null;
}

/** Why there is no chart: no history at all, or no seats to draw. */
export function emptyKind(days: readonly SeatHistoryDay[]): "no-data" | "no-seats" | null {
  if (days.every((d) => d.total === null)) return "no-data";
  const withData = days.filter(hasData);
  return withData.every((d) => d.total === 0) ? "no-seats" : null;
}

export type SeatUsageSummary = {
  first: DataDay;
  last: DataDay;
  peak: DataDay;
  disabledDays: number;
};

export function summarizeSeatUsage(days: readonly SeatHistoryDay[]): SeatUsageSummary | null {
  const data = days.filter(hasData);
  if (!data.length) return null;
  let peak = data[0]!;
  for (const d of data) if (d.assigned >= peak.assigned) peak = d;
  return {
    first: data[0]!,
    last: data[data.length - 1]!,
    peak,
    disabledDays: days.filter((d) => d.disabled).length,
  };
}
