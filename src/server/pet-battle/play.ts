import "server-only";
import { finishedMoveReply } from "@/lib/pet-battle/gates";
import { giveUp, pickMove } from "@/lib/pet-battle/match";
import type { Side } from "@/lib/pet-battle/rules";
import type { BattleAnswer } from "@/lib/pet-battle/view";
import type { BattleMoveInput } from "@/lib/validate/pet-battle";
import type { TxClient, TxPool } from "@/server/db/tx";
import type { OrgScope } from "@/server/http/org-scope";
import { notifyRoom } from "@/server/realtime/notify";
import {
  dbNow,
  fighterAnswer,
  finishMatch,
  lockMatch,
  ownMemberId,
  readMatch,
  readRounds,
  saveRounds,
  sideOf,
  type MatchRow,
} from "./store";
import { withBattleTx } from "./tx";

type Caller = { sub: string; access: "member" | "super_admin" };

export type PlayResult =
  | { ok: true; status: 200; value: BattleAnswer }
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "already_picked" | "round_closed" | "challenge_gone" };

const NOT_FOUND = { ok: false, status: 404, code: "not_found" } as const;

type Fighting = { c: TxClient; m: MatchRow; memberId: string; side: Side };

/** One transaction on the locked match; 404 for anyone but its two fighters. */
async function asFighter(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  fn: (f: Fighting) => Promise<PlayResult>,
): Promise<PlayResult> {
  return withBattleTx(pool, async (c) => {
    const memberId = await ownMemberId(c, scope, caller);
    if (!memberId) return NOT_FOUND;
    // Unlocked: the challenger and a set opponent never change (trigger), so an outsider never waits for the match.
    const peek = await readMatch(c, scope, id);
    if (!peek || !sideOf(peek, memberId)) return NOT_FOUND;
    const m = await lockMatch(c, scope, id);
    const side = m ? sideOf(m, memberId) : null;
    if (!m || !side) return NOT_FOUND;
    return fn({ c, m, memberId, side });
  });
}

const answer = async (scope: OrgScope, f: Fighting): Promise<PlayResult> => ({
  ok: true,
  status: 200,
  value: await fighterAnswer(f.c, scope, f.m.id, f.memberId, await dbNow(f.c, scope)),
});

/** GAM-10: records a choice. A refusal returns normally, so overdue rounds and their payout still commit. */
export async function chooseMove(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  input: BattleMoveInput,
): Promise<PlayResult> {
  return asFighter(pool, scope, caller, id, async (f) => {
    const { c, m, side } = f;
    if (m.status === "finished") {
      const reply = finishedMoveReply(
        await readRounds(c, scope, m.id),
        side,
        input.round,
        input.move,
      );
      return reply === "replay" ? answer(scope, f) : { ok: false, status: 409, code: reply };
    }
    if (m.status !== "running") return { ok: false, status: 409, code: "round_closed" };

    const now = await dbNow(c, scope);
    const res = pickMove(
      m.started_at!.getTime(),
      await readRounds(c, scope, m.id),
      side,
      input.round,
      input.move,
      now.getTime(),
    );
    await saveRounds(c, scope, m.id, res.changed);
    if (res.result) await finishMatch(c, scope, m, res.result);
    if (res.changed.length > 0 || res.result) await notifyRoom(c, scope, m.room_id, "battle");
    return res.ok ? answer(scope, f) : { ok: false, status: 409, code: res.code };
  });
}

/** GAM-10 *Give up*: the opponent wins at once, unless overdue rounds had already decided the match. */
export async function giveUpMatch(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
): Promise<PlayResult> {
  return asFighter(pool, scope, caller, id, async (f) => {
    const { c, m, side } = f;
    if (m.status === "finished") return answer(scope, f);
    if (m.status !== "running") return { ok: false, status: 409, code: "challenge_gone" };

    const now = await dbNow(c, scope);
    const res = giveUp(
      m.started_at!.getTime(),
      await readRounds(c, scope, m.id),
      side,
      now.getTime(),
    );
    await saveRounds(c, scope, m.id, res.changed);
    await finishMatch(c, scope, m, res.result!);
    await notifyRoom(c, scope, m.room_id, "battle");
    return answer(scope, f);
  });
}
