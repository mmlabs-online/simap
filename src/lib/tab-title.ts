/** Browser tab title prefix with the unread chat count (PRE-08, D104). */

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
