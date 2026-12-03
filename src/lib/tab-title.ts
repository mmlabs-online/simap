/** Browser tab title prefix and favicon dot: one unread total (PRE-08, D104, D130). */

/** "" at 0 (or an invalid count), "(n) " up to 99, "(99+) " above. */
export function formatUnread(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  return n > 99 ? "(99+) " : `(${Math.floor(n)}) `;
}

export function withUnreadPrefix(base: string, n: number): string {
  return `${formatUnread(n)}${base}`;
}

/** Removes a count prefix at the start of the title only. */
export function stripUnreadPrefix(title: string): string {
  return title.replace(/^\(\d+\+?\) /, "");
}

/** The shell uses the check-in view's live count only while that view is mounted and the tab is visible. */
export function isLiveCount(input: {
  checkinMounted: boolean;
  hidden: boolean;
  published: number | null;
}): boolean {
  return input.checkinMounted && !input.hidden && input.published !== null;
}

const clamp = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** D130: the shown room's unread chat + unread mentions in other rooms + unread bell notifications. */
export function tabUnreadTotal(input: { room: number; mentions: number; bell: number }): number {
  return clamp(input.room) + clamp(input.mentions) + clamp(input.bell);
}

/** The bell count for the tab: the polled one while hidden (the member stream is closed then), else the bell's own. */
export function bellForTab(input: {
  hidden: boolean;
  provider: number;
  polled: number | null;
}): number {
  return input.hidden && input.polled !== null ? input.polled : input.provider;
}

/** The favicon dot is on exactly when the title shows a prefix. */
export function faviconBadgeOn(total: number): boolean {
  return formatUnread(total) !== "";
}
