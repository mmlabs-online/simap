import type { CelebrationLine } from "@/lib/points/celebration";
import type { PointsSettings } from "@/lib/points/settings";
import { cookieCelebrationCopy as copy } from "../copy/cookie-celebration";
import { formatDayMonth, sourceLabel } from "./history-format";
import { minutesToTime } from "./points-state";

/** "09:00" from the public settings, or null when unknown or not a valid cutoff. */
export function celebrationCutoffText(
  settings: Pick<PointsSettings, "checkinCutoffMinutes"> | null,
): string | null {
  return settings === null ? null : minutesToTime(settings.checkinCutoffMinutes);
}

/** The line text and the muted quote below it (kudos, grant and mission reasons). No check-in time is ever shown. */
export function celebrationLineText(
  line: CelebrationLine,
  cutoff: string | null,
): { text: string; quote: string | null } {
  switch (line.kind) {
    case "checkin": {
      const base =
        line.first !== null && line.early !== null
          ? copy.pair(line.first, line.early, cutoff)
          : line.first !== null
            ? copy.first(line.first)
            : copy.early(line.early ?? 0, cutoff);
      return {
        text: line.isToday ? base : `${base} ${copy.onDate(formatDayMonth(line.date))}`,
        quote: null,
      };
    }
    case "kudos":
      return {
        text: copy.kudos(line.from.kind === "person" ? line.from.name : null, line.amount),
        quote: line.reason,
      };
    case "grant":
      return {
        text:
          line.from.kind === "system"
            ? copy.grantSystem(line.amount)
            : line.from.name === null
              ? copy.grantAdmin(line.amount)
              : copy.grant(line.from.name, line.amount),
        quote: line.reason,
      };
    case "mission":
      return { text: copy.mission(line.amount), quote: line.reason };
    case "lottery":
      return { text: copy.lottery(line.drawNo, line.amount), quote: null };
    case "auto":
      return { text: copy.auto(sourceLabel(line.source), line.amount), quote: null };
  }
}
