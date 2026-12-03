/** The room URL with an optional open seat; no seat keeps it clean. */
export function roomSeatHref(pathname: string, seat: string | null): string {
  return seat === null ? pathname : `${pathname}?seat=${encodeURIComponent(seat)}`;
}
