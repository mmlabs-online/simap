/** Which tug-of-war opponents an account may play this week (GAM-19): the ladder starts again each week. Pure code. */
import { weekWindowUtc7 } from "@/lib/points/week";
import { TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";

export type TugRung = "locked" | "open" | "beaten";

/**
 * `wins` may hold any weeks: only plays started in the UTC+7 week of `now` count. The cat is always open; each next
 * opponent opens once the one before it is beaten. A beaten opponent stays playable.
 */
export function tugLadder(
  wins: readonly { opponent: TugOpponentId; startedAt: Date }[],
  now: Date,
): Record<TugOpponentId, TugRung> {
  const week = weekWindowUtc7(now).weekStart;
  const beaten = new Set(
    wins.filter((w) => weekWindowUtc7(w.startedAt).weekStart === week).map((w) => w.opponent),
  );
  const ladder = {} as Record<TugOpponentId, TugRung>;
  TUG_OPPONENTS.forEach(({ id }, i) => {
    const before = TUG_OPPONENTS[i - 1];
    ladder[id] = beaten.has(id) ? "beaten" : !before || beaten.has(before.id) ? "open" : "locked";
  });
  return ladder;
}
