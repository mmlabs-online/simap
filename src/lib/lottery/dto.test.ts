import { describe, expect, it } from "vitest";
import { toMyResult, toResult, toUnsettledDraw } from "./dto";

const row = {
  id: "d1",
  drawNo: 3,
  openedAt: "o",
  salesCloseAt: "s",
  drawAt: "d",
  ticketPrice: 10,
  jackpot: 1000,
  commitment: "c".repeat(64),
  number: 123,
  salt: "ff".repeat(32),
  ticketCap: 9,
};

describe("dto", () => {
  it("unsettled draw DTOs have no number, salt or ticketCap key, even when the row carries them", () => {
    const dto = toUnsettledDraw(row, { myTickets: ["010"], jackpotPending: false });
    expect(Object.keys(dto).sort()).toEqual(
      [
        "commitment",
        "drawAt",
        "drawNo",
        "id",
        "jackpot",
        "jackpotPending",
        "myRemaining",
        "myTickets",
        "openedAt",
        "salesCloseAt",
        "ticketPrice",
      ].sort(),
    );
    expect(JSON.stringify(dto)).not.toContain("ffff");
  });

  it("result DTO: number as three digits, hex salt and commitment, winners null when names are hidden", () => {
    const r = toResult(
      {
        ...row,
        number: "007",
        settledAt: "x",
        winningTicketCount: 0,
        prizePerTicket: 0,
        remainder: 1000,
      },
      null,
    );
    expect(r).toMatchObject({ number: "007", winners: null, remainder: 1000 });
    expect(Object.keys(r)).not.toContain("ticketCap");
    expect(toMyResult({ ...row, number: "007" }, [{ number: "007", won: true }], 5)).toMatchObject({
      drawId: "d1",
      prize: 5,
    });
  });

  it("myRemaining = 500 - my tickets, never below 0, 0 for super-admin; jackpotPending passes through", () => {
    const n = (k: number) => Array.from({ length: k }, (_, i) => String(i).padStart(3, "0"));
    expect(toUnsettledDraw(row, { myTickets: [], jackpotPending: true }).myRemaining).toBe(500);
    expect(toUnsettledDraw(row, { myTickets: n(3), jackpotPending: true }).myRemaining).toBe(497);
    expect(toUnsettledDraw(row, { myTickets: n(500), jackpotPending: false }).myRemaining).toBe(0);
    expect(toUnsettledDraw(row, { myTickets: n(501), jackpotPending: false }).myRemaining).toBe(0);
    expect(
      toUnsettledDraw(row, { myTickets: [], jackpotPending: true, superAdmin: true }).myRemaining,
    ).toBe(0);
    expect(toUnsettledDraw(row, { myTickets: [], jackpotPending: true }).jackpotPending).toBe(true);
    expect(
      toUnsettledDraw(row, { myTickets: n(3), jackpotPending: false, cap: 80 }).myRemaining,
    ).toBe(77);
    expect(
      toUnsettledDraw(row, { myTickets: n(81), jackpotPending: false, cap: 80 }).myRemaining,
    ).toBe(0);
  });
});
