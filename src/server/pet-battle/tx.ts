import "server-only";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";

const DEADLOCK = "40P01";
const ATTEMPTS = 3;

const sqlState = (err: unknown): unknown => (err as { code?: unknown } | null)?.code;

/**
 * `withTx`, run again from the start when Postgres aborts it as a deadlock victim (the member sync locks members in no
 * order). Safe to repeat: every write and `pg_notify` rolls back with the aborted attempt.
 */
export async function withBattleTx<T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await withTx(pool, fn);
    } catch (err) {
      if (sqlState(err) !== DEADLOCK || attempt >= ATTEMPTS) throw err;
    }
  }
}

/** What a unique violation of the battle tables means to the caller; null for any other error. */
export function battleConflict(err: unknown): "arena_busy" | "already_in_battle" | "replay" | null {
  if (sqlState(err) !== "23505") return null;
  switch ((err as { constraint?: unknown }).constraint) {
    case "pet_battles_org_room_live_key":
      return "arena_busy";
    case "pet_battle_fighters_pkey":
      return "already_in_battle";
    case "pet_battles_open_request_key":
    case "pet_battles_accept_request_key":
      return "replay";
    default:
      return null;
  }
}

/**
 * Logs the SQLSTATE and the match id only: a pg check error's `detail` holds the failing row, pending moves included
 * (GAM-12, R3).
 */
export function logBattleFailure(err: unknown, matchId?: string): void {
  const code = sqlState(err);
  console.error(
    JSON.stringify({
      event: "pet_battle_settle_failed",
      code: typeof code === "string" ? code : "error",
      matchId,
    }),
  );
}
