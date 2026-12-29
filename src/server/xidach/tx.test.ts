import { afterEach, describe, expect, it, vi } from "vitest";
import { logXidachFailure, withXidachTx, XidachFault, xidachConflict } from "./tx";

const pgError = (code: string, extra: object = {}) =>
  Object.assign(new Error("db"), { code, ...extra });

const pool = () => ({
  connect: async () => ({ query: async () => ({ rows: [] }), release: () => {} }),
});

afterEach(() => vi.restoreAllMocks());

describe("xidachConflict", () => {
  it("each constraint to its meaning; anything else is null", () => {
    for (const [code, constraint, meaning] of [
      ["23505", "xidach_rounds_org_room_live_key", "table_busy"],
      ["23505", "xidach_participants_pkey", "already_playing"],
      ["23505", "xidach_hands_round_member_key", "already_playing"],
      ["23505", "xidach_hands_round_seat_key", "seat_taken"],
      ["23505", "xidach_rounds_request_key", "replay"],
      ["23505", "xidach_hands_request_key", "replay"],
      ["23514", "xidach_rounds_bet_total_check", "bank_limit"],
      ["23514", "xidach_rounds_range_check", "invalid_range"],
      ["23514", "xidach_rounds_bank_check", "bank_too_small"],
      ["55000", "xidach_hands_round_open", "round_closed"],
    ] as const) {
      expect(xidachConflict(pgError(code, { constraint }))).toBe(meaning);
    }
    for (const err of [
      pgError("55000", { constraint: "xidach_rounds_fixed" }),
      pgError("55000", { constraint: "xidach_hands_fixed" }),
      pgError("23514", { constraint: "xidach_rounds_state_check" }),
      pgError("23514", { constraint: "xidach_rounds_org_room_live_key" }),
      new Error("x"),
      null,
    ]) {
      expect(xidachConflict(err)).toBeNull();
    }
  });
});

describe("no database detail", () => {
  const failing = pgError("23514", {
    constraint: "xidach_rounds_bet_total_check",
    detail: "Failing row contains (secret-bank)",
  });

  it("an error leaving the transaction keeps the code and constraint only", async () => {
    const err = await withXidachTx(pool(), async () => {
      throw failing;
    }).catch((e: unknown) => e as Error);
    expect(err).toMatchObject({ code: "23514", constraint: "xidach_rounds_bet_total_check" });
    expect("detail" in (err as object)).toBe(false);
    expect(err.message).not.toContain("secret");
    const own = new Error("xidach: ledger insert conflict");
    await expect(
      withXidachTx(pool(), async () => {
        throw own;
      }),
    ).rejects.toBe(own);
  });

  it("the log line holds the SQLSTATE and the round id only", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    logXidachFailure(failing, "round-1");
    logXidachFailure(new Error("secret-bank"));
    expect(log.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
      { event: "xidach_settle_failed", code: "23514", roundId: "round-1" },
      { event: "xidach_settle_failed", code: "error" },
    ]);
  });
});

describe("a broken round", () => {
  it("is logged at most once a minute per round and code", () => {
    vi.useFakeTimers();
    try {
      const lines: { code: string; roundId?: string }[] = [];
      vi.spyOn(console, "error").mockImplementation((l) => void lines.push(JSON.parse(String(l))));
      const bad = new Error("xidach: bad table (deck)");
      for (let i = 0; i < 30; i++) {
        logXidachFailure(bad, "broken-1");
        vi.advanceTimersByTime(1000);
      }
      logXidachFailure(bad, "broken-2");
      // A lock timeout and a failure without a round are always logged; another code of the round is not hidden.
      logXidachFailure(pgError("55P03"), "broken-1");
      logXidachFailure(pgError("55P03"), "broken-1");
      logXidachFailure(bad);
      logXidachFailure(bad);
      expect(lines.map((l) => [l.roundId, l.code])).toEqual([
        ["broken-1", "error"],
        ["broken-2", "error"],
        ["broken-1", "55P03"],
        ["broken-1", "55P03"],
        [undefined, "error"],
        [undefined, "error"],
      ]);
      vi.advanceTimersByTime(30_000);
      logXidachFailure(bad, "broken-1");
      expect(lines).toHaveLength(7);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a fault's reason", () => {
  it("is logged without the message, and another reason of the round is not hidden", () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((l) => void lines.push(String(l)));
    const fault = (reason: string) => new XidachFault(reason, "xidach: secret-card");
    for (const reason of ["deck", "deck", "repeated_card"]) {
      logXidachFailure(fault(reason), "faulty-1");
    }
    logXidachFailure(new Error("secret-card"), "faulty-2");
    expect(lines.map((l) => JSON.parse(l))).toEqual([
      { event: "xidach_settle_failed", code: "error", reason: "deck", roundId: "faulty-1" },
      {
        event: "xidach_settle_failed",
        code: "error",
        reason: "repeated_card",
        roundId: "faulty-1",
      },
      { event: "xidach_settle_failed", code: "error", roundId: "faulty-2" },
    ]);
    expect(lines.join()).not.toContain("secret");
  });
});
