import { parseSeason, type Season } from "@/lib/season";
import type { Validated } from "./room";

/** PUT /api/org/settings body: exactly `{ season }`. `field: "body"` = malformed (400), `"season"` = unlisted key (422). */
export function validateSeasonPut(body: unknown): Validated<{ season: Season | null }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "season") return { ok: false, field: "body" };
  const v = (body as { season: unknown }).season;
  if (v === null) return { ok: true, value: { season: null } };
  if (typeof v !== "string") return { ok: false, field: "body" };
  const season = parseSeason(v);
  return season ? { ok: true, value: { season } } : { ok: false, field: "season" };
}
