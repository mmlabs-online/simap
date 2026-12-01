import { workDateUtc7 } from "@/lib/presence/work-date";
import type { ChatMessageDto } from "./types";

export type DayLabel = { kind: "today" } | { kind: "yesterday" } | { kind: "date"; text: string };
export type DayGroup = { dayKey: string; day: DayLabel; messages: ChatMessageDto[] };

const DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  weekday: "short",
  day: "numeric",
  month: "short",
});
const DAY_MS = 86_400_000;

function label(dayKey: string, now: Date): DayLabel {
  const today = workDateUtc7(now);
  if (dayKey === today) return { kind: "today" };
  if (dayKey === workDateUtc7(new Date(now.getTime() - DAY_MS))) return { kind: "yesterday" };
  const parts = Object.fromEntries(
    DATE.formatToParts(new Date(`${dayKey}T12:00:00+07:00`)).map((p) => [p.type, p.value]),
  );
  return { kind: "date", text: `${parts.weekday} ${parts.day} ${parts.month}` };
}

/** Splits an ascending list into one group per UTC+7 work day (D35, D79). An unparseable time joins the previous group. */
export function groupByDay(messages: readonly ChatMessageDto[], now: Date): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const m of messages) {
    const t = Date.parse(m.createdAt);
    const key = Number.isNaN(t) ? groups.at(-1)?.dayKey : workDateUtc7(new Date(t));
    if (key === undefined) continue;
    const last = groups.at(-1);
    if (last && last.dayKey === key) last.messages.push(m);
    else groups.push({ dayKey: key, day: label(key, now), messages: [m] });
  }
  return groups;
}
