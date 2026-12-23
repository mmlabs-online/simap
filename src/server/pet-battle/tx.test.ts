import { describe, expect, it, vi } from "vitest";
import { battleConflict, logBattleFailure, withBattleTx } from "./tx";

const pgError = (code: string, extra: object = {}) =>
  Object.assign(new Error("db"), { code, ...extra });

function pool() {
  const statements: string[] = [];
  return {
    statements,
    connect: async () => ({
      query: async (text: string) => {
        statements.push(text);
        return { rows: [] };
      },
      release: () => {},
    }),
  };
}

describe("withBattleTx", () => {
  it("40P01 re-runs the whole transaction, at most 3 attempts", async () => {
    const p = pool();
    let n = 0;
    const out = await withBattleTx(p, async () => {
      if (++n < 3) throw pgError("40P01");
      return "done";
    });
    expect([out, n]).toEqual(["done", 3]);
    expect(p.statements).toEqual(["begin", "rollback", "begin", "rollback", "begin", "commit"]);

    const always = vi.fn(async () => {
      throw pgError("40P01");
    });
    await expect(withBattleTx(pool(), always)).rejects.toMatchObject({ code: "40P01" });
    expect(always).toHaveBeenCalledTimes(3);
  });

  it("other errors are not retried", async () => {
    for (const err of [pgError("23505"), pgError("55P03"), new Error("x")]) {
      const fn = vi.fn(async () => {
        throw err;
      });
      await expect(withBattleTx(pool(), fn)).rejects.toBe(err);
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });
});

describe("battleConflict", () => {
  it("maps 23505 by constraint name", () => {
    const of = (constraint: string) => battleConflict(pgError("23505", { constraint }));
    expect(of("pet_battles_org_room_live_key")).toBe("arena_busy");
    expect(of("pet_battle_fighters_pkey")).toBe("already_in_battle");
    expect(of("pet_battles_open_request_key")).toBe("replay");
    expect(of("pet_battles_accept_request_key")).toBe("replay");
    expect(of("points_ledger_org_member_source_ref_key")).toBeNull();
    expect(battleConflict(pgError("23514", { constraint: "pet_battle_fighters_pkey" }))).toBeNull();
    expect(battleConflict(null)).toBeNull();
  });
});

describe("logBattleFailure", () => {
  it("logs the SQLSTATE only, even when the detail holds a move", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logBattleFailure(
      pgError("23514", { detail: "Failing row contains (special, guard).", message: "special" }),
    );
    logBattleFailure(new Error("attack"), "m1");
    expect(spy.mock.calls).toEqual([
      [JSON.stringify({ event: "pet_battle_settle_failed", code: "23514" })],
      [JSON.stringify({ event: "pet_battle_settle_failed", code: "error", matchId: "m1" })],
    ]);
    spy.mockRestore();
  });
});
