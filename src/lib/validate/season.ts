import {
  EFFECTS_MAX,
  EFFECT_KEYS,
  parseSeason,
  seasonEffects,
  type EffectKey,
  type Season,
} from "@/lib/season";
import type { Validated } from "./room";

/**
 * PUT /api/org/settings body: `{ season }` or `{ season, effects }`. `field: "body"` = malformed (400), `"season"` =
 * unlisted key (422), `"effects"` = unknown effect or one the season does not define (422). `effects` is omitted from
 * the value when the body has none (the server keeps the stored list).
 */
export function validateSeasonPut(
  body: unknown,
): Validated<{ season: Season | null; effects?: EffectKey[] }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const keys = Object.keys(body);
  if (!keys.includes("season") || keys.some((k) => k !== "season" && k !== "effects")) {
    return { ok: false, field: "body" };
  }
  const { season: rawSeason, effects: rawEffects } = body as { season: unknown; effects?: unknown };
  if (rawSeason !== null && typeof rawSeason !== "string") return { ok: false, field: "body" };
  const hasEffects = keys.includes("effects");
  if (
    hasEffects &&
    (!Array.isArray(rawEffects) ||
      rawEffects.length > EFFECTS_MAX ||
      rawEffects.some((e) => typeof e !== "string"))
  ) {
    return { ok: false, field: "body" };
  }
  const season = rawSeason === null ? null : parseSeason(rawSeason);
  if (rawSeason !== null && season === null) return { ok: false, field: "season" };
  if (!hasEffects) return { ok: true, value: { season } };
  const offered = seasonEffects(season);
  const given = rawEffects as string[];
  if (given.some((e) => !(offered as readonly string[]).includes(e))) {
    return { ok: false, field: "effects" };
  }
  return {
    ok: true,
    value: { season, effects: EFFECT_KEYS.filter((k) => given.includes(k)) },
  };
}
