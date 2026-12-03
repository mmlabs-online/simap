import "server-only";

export type SeatSetConflict =
  | { status: 409; code: "seat_set_name_taken" }
  | { status: 422; code: "seat_set_item_invalid" | "not_allowed" | "seat_set_item_required" };

/** DB backstops on `seat_sets_*` constraints as domain refusals. Anything else is not a domain refusal. */
export function seatSetConflict(err: unknown): SeatSetConflict | null {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  if (e === null || typeof e !== "object") return null;
  if (e.code === "23505" && e.constraint === "seat_sets_org_name_key") {
    return { status: 409, code: "seat_set_name_taken" };
  }
  if (
    e.code === "23503" &&
    (e.constraint === "seat_sets_desk_fkey" || e.constraint === "seat_sets_chair_fkey")
  ) {
    return { status: 422, code: "seat_set_item_invalid" };
  }
  if (e.code === "23514" && e.constraint === "seat_sets_default_not_hidden_check") {
    return { status: 422, code: "not_allowed" };
  }
  if (e.code === "23514" && e.constraint === "seat_sets_keys_check") {
    return { status: 422, code: "seat_set_item_required" };
  }
  return null;
}
