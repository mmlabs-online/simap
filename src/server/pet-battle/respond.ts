import "server-only";
import type { ApiErrorBody } from "@/lib/api/error";
import type { BattleAnswer } from "@/lib/pet-battle/view";
import { apiError } from "@/server/http/respond";
import type { ChallengeResult } from "./challenge";
import type { PlayResult } from "./play";

const NO_STORE = { "Cache-Control": "no-store" };

export const battleJson = (value: unknown, status = 200): Response =>
  Response.json(value, { status, headers: NO_STORE });

/** A service result as a response; the stake refusals carry their `cap` or `remaining`, the opening limit its wait. */
export function battleResponse(
  r: ChallengeResult | PlayResult | { ok: true; status?: 200; value: BattleAnswer },
): Response {
  if (r.ok) return battleJson(r.value, r.status ?? 200);
  if (r.code === "stake_limit" || r.code === "daily_stake_limit") {
    const body: ApiErrorBody = {
      error:
        r.code === "stake_limit"
          ? { code: r.code, cap: r.cap }
          : { code: r.code, remaining: r.remaining },
    };
    return battleJson(body, r.status);
  }
  const res = apiError(r.status, r.code);
  if (r.code === "too_many_challenges") res.headers.set("Retry-After", String(r.retryAfterS));
  return res;
}
