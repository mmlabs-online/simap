import type { MemberSyncState } from "@/lib/members/types";
import { apiErrorMessage } from "../copy/api";
import { membersCopy } from "../copy/members";

const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "Last synced ..." for the Members page; times beyond an hour show in UTC+7 (Asia/Ho_Chi_Minh, D35). */
export function syncLabel(state: MemberSyncState, now: Date): string {
  if (state.lastSuccessAt === null) return membersCopy.sync.never;
  const at = new Date(state.lastSuccessAt);
  if (Number.isNaN(at.getTime())) return membersCopy.sync.never;
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return membersCopy.sync.justNow;
  if (minutes < 60) return membersCopy.sync.minutesAgo(minutes);
  return membersCopy.sync.at(TIME_FORMAT.format(at));
}

/** The line under the button: the failure of the last call, else of the last stored attempt, else none. */
export function syncErrorMessage(state: MemberSyncState, errorCode: string | null): string | null {
  if (errorCode !== null) return apiErrorMessage(errorCode);
  return state.lastResult === null || state.lastResult === "ok"
    ? null
    : apiErrorMessage(state.lastResult);
}
