import "server-only";

export type CharacterOptionConflict =
  | { status: 409; code: "option_name_taken" }
  | { status: 422; code: "invalid_option" };

const CHECKS = [
  "character_colours_name_check",
  "character_colours_hex_check",
  "character_colours_kind_check",
  "character_hair_styles_name_check",
  "wardrobe_items_name_check",
];

/** DB backstops on `character_*` constraints as domain refusals. Anything else is not a domain refusal. */
export function characterOptionConflict(err: unknown): CharacterOptionConflict | null {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  if (e === null || typeof e !== "object") return null;
  if (e.code === "23505" && e.constraint === "character_colours_org_kind_name_key") {
    return { status: 409, code: "option_name_taken" };
  }
  if (e.code === "23514" && typeof e.constraint === "string" && CHECKS.includes(e.constraint)) {
    return { status: 422, code: "invalid_option" };
  }
  return null;
}
