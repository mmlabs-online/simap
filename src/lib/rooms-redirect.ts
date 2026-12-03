/**
 * Where a User lands instead of the Rooms pages (D108): `/rooms` → `/checkin`,
 * `/rooms/<code>[/edit]` → `/checkin?room=<code>` keeping a single non-empty `seat`.
 * Returns null when the path is not under `/rooms`. UX only; the API still enforces permissions.
 */
export function userRoomsRedirectTarget(pathname: string, search: string): string | null {
  const match = /^\/rooms(?:\/([^/]+)(?:\/edit)?)?\/?$/.exec(pathname);
  if (!match) return null;
  const code = match[1];
  if (code === undefined) return "/checkin";
  const seats = new URLSearchParams(search).getAll("seat");
  const seat = seats.length === 1 ? seats[0] : "";
  // `code` is already percent-encoded in the pathname.
  const room = `/checkin?room=${code}`;
  return seat === "" ? room : `${room}&seat=${encodeURIComponent(seat)}`;
}
