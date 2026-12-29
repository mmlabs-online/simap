import { describe, expect, it } from "vitest";
import { validateOpenRound, validatePlaceBet } from "./xidach";

const ID = "aaaaaaaa-1111-4111-8111-111111111111";
const OPEN = { requestId: ID, roomId: ID, minBet: 1, maxBet: 10, bank: 100 };
const BET = { requestId: ID, bet: 5 };
const BAD_NUMBERS = [-1, 1.5, "5", 1e300, Number.MAX_SAFE_INTEGER + 1, NaN, null, undefined];

describe("xì dách bodies", () => {
  it("accepts exact keys; 0 and large safe numbers pass on to the service", () => {
    expect(validateOpenRound(OPEN)).toEqual({ ok: true, value: OPEN });
    expect(validatePlaceBet(BET)).toEqual({ ok: true, value: BET });
    expect(validateOpenRound({ ...OPEN, minBet: 0, maxBet: 0, bank: 0 }).ok).toBe(true);
    expect(validatePlaceBet({ ...BET, bet: 0 }).ok).toBe(true);
    expect(validatePlaceBet({ ...BET, bet: Number.MAX_SAFE_INTEGER }).ok).toBe(true);
  });

  it("refuses missing and extra keys, other shapes and non-canonical uuids", () => {
    const { bank: _bank, ...noBank } = OPEN;
    for (const body of [noBank, { ...OPEN, x: 1 }, [OPEN], null, "x", {}]) {
      expect(validateOpenRound(body).ok).toBe(false);
    }
    for (const body of [{ requestId: ID }, { ...BET, x: 1 }, null]) {
      expect(validatePlaceBet(body).ok).toBe(false);
    }
    for (const bad of [ID.toUpperCase(), "x", 1]) {
      expect(validateOpenRound({ ...OPEN, requestId: bad }).ok).toBe(false);
      expect(validateOpenRound({ ...OPEN, roomId: bad }).ok).toBe(false);
      expect(validatePlaceBet({ ...BET, requestId: bad }).ok).toBe(false);
    }
  });

  it("refuses negative, fraction, string and huge numbers", () => {
    for (const n of BAD_NUMBERS) {
      for (const key of ["minBet", "maxBet", "bank"]) {
        expect(validateOpenRound({ ...OPEN, [key]: n }).ok, `${key} ${n}`).toBe(false);
      }
      expect(validatePlaceBet({ ...BET, bet: n }).ok, `bet ${n}`).toBe(false);
    }
  });
});
