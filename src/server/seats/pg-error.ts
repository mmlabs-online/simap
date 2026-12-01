import "server-only";

/** The devices FK backstop: a device appeared on a seat that was being deleted. Anything else is not a domain refusal. */
export function seatConflict(err: unknown): "seat_not_empty" | null {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  return e?.code === "23503" && e.constraint === "devices_seat_fkey" ? "seat_not_empty" : null;
}

/** The ROO-03 backstop triggers: an occupant or a placed device appeared in a disabled room. */
export function roomDisabled(err: unknown): boolean {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  return (
    e?.code === "23514" &&
    (e.constraint === "seats_occupant_room_enabled" || e.constraint === "devices_seat_room_enabled")
  );
}
