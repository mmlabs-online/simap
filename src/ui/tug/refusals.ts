/** The sheet's words for why a start was refused and why a result did not count (GAM-20 *Refusals*). Pure text. */
import { apiErrorMessage } from "../copy/api";
import { tugSheetCopy as copy } from "../copy/tug";

/** Why Pay is off or a start was refused. `busySeconds`: how long the member's last match still runs. */
export function tugRefusal(code: string, busySeconds: number | null = null): string {
  switch (code) {
    case "already_playing":
      return busySeconds === null
        ? copy.blocked.already_playing!
        : `${copy.blocked.already_playing} ${copy.lastMatch(busySeconds)}`;
    case "not_checked_in":
    case "not_checked_in_here":
      return copy.checkIn;
    case "too_far":
      return copy.walkUp;
    case "not_found":
      return copy.noMachine;
    default:
      return copy.blocked[code] ?? apiErrorMessage(code);
  }
}

/** Only a new page has the new game rules. */
export const needsReload = (code: string): boolean => code === "tug_rules_changed";

/** The heading and the line under it of a match without a result. */
export function tugFailureWords(code: string): { title: string; detail: string | null } {
  if (code === "unconfirmed") return copy.unconfirmed;
  if (code === "late_start") return copy.lateStart;
  if (code === "not_found") return { title: copy.notFound, detail: null };
  const fee = code === "play_closed" || code === "invalid_timeline";
  return { title: copy.blocked[code] ?? apiErrorMessage(code), detail: fee ? copy.feeKept : null };
}
