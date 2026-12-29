import "server-only";
import type { TxClient, TxPool } from "@/server/db/tx";
import { withBattleTx } from "@/server/pet-battle/tx";

/*
 * A pg error's `detail` can hold the failing round row: the bank, the bet total and, from SIM-284, the deck (GAM-17).
 * Nothing here passes it on or logs it.
 */

type PgError = { code?: unknown; constraint?: unknown } | null;

/** The SQLSTATE and constraint name only; an error without a code is not from the database and is kept. */
function withoutDetail(err: unknown): unknown {
  const e = err as PgError;
  if (typeof e?.code !== "string") return err;
  return Object.assign(new Error("xidach: database error"), {
    code: e.code,
    constraint: typeof e.constraint === "string" ? e.constraint : undefined,
  });
}

/** `withBattleTx` (deadlock retry) whose errors carry no detail. */
export async function withXidachTx<T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> {
  try {
    return await withBattleTx(pool, fn);
  } catch (err) {
    throw withoutDetail(err);
  }
}

/** Every settlement and player write gives up on a lock after this, so a held row cannot drain the pool. */
export async function setLockTimeout(c: TxClient): Promise<void> {
  await c.query("set local lock_timeout = '1s'");
}

export const isLockTimeout = (err: unknown): boolean => (err as PgError)?.code === "55P03";

export type XidachConflict =
  | "table_busy"
  | "already_playing"
  | "seat_taken"
  | "replay"
  | "bank_limit"
  | "invalid_range"
  | "bank_too_small"
  | "round_closed";

const CONFLICTS: Record<string, XidachConflict> = {
  "23505 xidach_rounds_org_room_live_key": "table_busy",
  "23505 xidach_participants_pkey": "already_playing",
  "23505 xidach_hands_round_member_key": "already_playing",
  "23505 xidach_hands_round_seat_key": "seat_taken",
  "23505 xidach_rounds_request_key": "replay",
  "23505 xidach_hands_request_key": "replay",
  "23514 xidach_rounds_bet_total_check": "bank_limit",
  "23514 xidach_rounds_range_check": "invalid_range",
  "23514 xidach_rounds_bank_check": "bank_too_small",
  "55000 xidach_hands_round_open": "round_closed",
};

/** What a refusal of the schema backstops means; null for any other error. */
export function xidachConflict(err: unknown): XidachConflict | null {
  const e = err as PgError;
  return CONFLICTS[`${String(e?.code)} ${String(e?.constraint)}`] ?? null;
}

const LOG_MS = 60_000;
/** A fault of the round itself. `reason` is a fixed word, never a card, and is what the log line shows of it. */
export class XidachFault extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

/** `round:code:reason` -> when it was last logged by this process. */
const logged = new Map<string, number>();

/**
 * Logs the SQLSTATE, the round id and a fault's `reason` only, never a message. A broken round is retried by every
 * request that sees it, so each round, code and reason is logged at most once a minute (docs/xidach-runbook.md). A lock timeout is a busy round, not a broken one, and
 * is always logged.
 */
export function logXidachFailure(err: unknown, roundId?: string): void {
  const raw = (err as PgError)?.code;
  const code = typeof raw === "string" ? raw : "error";
  const reason = err instanceof XidachFault ? err.reason : undefined;
  if (roundId !== undefined && !isLockTimeout(err)) {
    const now = Date.now();
    const key = `${roundId}:${code}:${reason}`;
    if (now - (logged.get(key) ?? -LOG_MS) < LOG_MS) return;
    for (const [k, at] of logged) if (now - at >= LOG_MS) logged.delete(k);
    logged.set(key, now);
  }
  console.error(JSON.stringify({ event: "xidach_settle_failed", code, reason, roundId }));
}
