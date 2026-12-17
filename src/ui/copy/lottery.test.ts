import { describe, expect, it } from "vitest";
import { bubbleText } from "@/lib/chat/bubbles";
import type { ResultDto } from "@/lib/lottery/types";
import { lotteryCopy } from "./lottery";

const res = (over: Partial<ResultDto> = {}): ResultDto => ({
  id: "r",
  drawNo: 12,
  drawAt: "2026-12-15T05:00:00Z",
  settledAt: "2026-12-15T05:00:01Z",
  number: "472",
  salt: "s",
  commitment: "c",
  jackpot: 900,
  winningTicketCount: 0,
  prizePerTicket: 0,
  remainder: 0,
  winners: null,
  ...over,
});

describe("lotteryCopy.kiosk.result", () => {
  const r = (over: Partial<ResultDto> = {}) => lotteryCopy.kiosk.result(res(over));
  it("spaces the digits and adds the winners", () => {
    expect(r()).toBe("Draw #12: 4 7 2");
    expect(r({ winningTicketCount: 1 })).toBe("Draw #12: 4 7 2 · 1 winner");
    expect(r({ winningTicketCount: 2 })).toBe("Draw #12: 4 7 2 · 2 winners");
    expect(r({ winners: ["An", "Bình"], winningTicketCount: 2 })).toBe(
      "Draw #12: 4 7 2 · An, Bình",
    );
    expect(r({ winners: [] })).toBe("Draw #12: 4 7 2");
  });
  it("keeps Vietnamese names in NFC and cuts long names to the bubble cap", () => {
    const nfd = "Bế".normalize("NFD");
    expect(bubbleText(r({ winners: [nfd], winningTicketCount: 1 }))).toContain("Bế");
    const cut = Array.from(
      bubbleText(r({ number: "000", winners: ["N".repeat(80)], winningTicketCount: 1 }), 64),
    );
    expect(cut).toHaveLength(65);
    expect(cut.at(-1)).toBe("…");
  });
  it("any_order: 'Any order wins' and a count of 2-digit tickets, never a 2-digit name", () => {
    const any = { matchRule: "any_order" as const, twoDigitPrize: 100, twoDigitTicketCount: 8 };
    expect(r(any)).toBe("Draw #12: 4 7 2 · Any order wins · 8 tickets matched 2 digits");
    // With a winner count the text exceeds 64 characters: "Any order wins" is dropped, the count stays.
    expect(r({ ...any, winningTicketCount: 1 })).toBe(
      "Draw #12: 4 7 2 · 1 winner · 8 tickets matched 2 digits",
    );
    expect(r({ ...any, twoDigitTicketCount: 1 })).toContain("1 ticket matched 2 digits");
    expect(r({ matchRule: "any_order", twoDigitPrize: 100 })).toBe(
      "Draw #12: 4 7 2 · Any order wins",
    );
    expect(r({ ...any, twoDigitPrize: 0 })).toBe("Draw #12: 4 7 2 · Any order wins");
    expect(r({ twoDigitTicketCount: 8, twoDigitPrize: 100 })).toBe("Draw #12: 4 7 2");
  });
});

describe("lotteryCopy.rule.line, odds and cap text", () => {
  it("ruleLine: any_order with prize, prize 0, exact", () => {
    const line = lotteryCopy.rule.line;
    expect(line("any_order", 100)).toBe(
      "Match all 3 digits in any order: share the jackpot. Match 2: +100 cookies.",
    );
    expect(line("any_order", 0)).toBe("Match all 3 digits in any order: share the jackpot.");
    expect(line("exact", 100)).toBe("This draw: exact order");
  });
  it("odds line is the OQ-304 string", () => {
    expect(lotteryCopy.sheet.odds).toBe(
      "Three different digits: 6 in 1,000 for the jackpot. A pair: 3 in 1,000. Three of a kind: 1 in 1,000.",
    );
  });
  it("capRemaining and block.cap use the draw's limit", () => {
    expect(lotteryCopy.buy.capRemaining(3, 80)).toBe(
      "You can hold at most 80 tickets in one draw. You can buy 3 more.",
    );
    expect(lotteryCopy.buy.capRemaining(3, undefined)).toBe(
      "You can hold the ticket limit in one draw. You can buy 3 more.",
    );
    expect(lotteryCopy.buy.block.cap(0, 80)).toBe("You can hold at most 80 tickets in this draw.");
    expect(lotteryCopy.buy.block.cap(1, 80)).toBe("You can buy 1 more ticket in this draw.");
  });
  it("card.won shows both prize parts", () => {
    const w = lotteryCopy.card.won;
    expect(w({ jackpot: 1234, twoDigitCount: 0, twoDigitAmount: 0 })).toBe("You won 1,234 cookies");
    expect(w({ jackpot: 0, twoDigitCount: 3, twoDigitAmount: 300 })).toBe(
      "You won 300 cookies (2 digits × 3 tickets)",
    );
    expect(w({ jackpot: 934, twoDigitCount: 3, twoDigitAmount: 300 })).toBe(
      "You won 1,234 cookies (jackpot 934 + 2 digits × 3 tickets 300)",
    );
  });
  it("results and badges", () => {
    expect(lotteryCopy.results.number("472")).toBe("Number 4 7 2");
    expect(lotteryCopy.results.twoDigit(3, 100)).toBe(
      "3 tickets matched 2 digits · 100 cookies each",
    );
    expect(lotteryCopy.ticketSr("158", "won_2")).toBe("1 5 8, 2 digits");
  });
});

describe("lotteryCopy.kiosk.prize", () => {
  it("shows the cookies with thousands separators", () => {
    expect(lotteryCopy.kiosk.prize(5)).toBe("+5 cookies!");
    expect(lotteryCopy.kiosk.prize(1234)).toBe("+1,234 cookies!");
  });
});

describe("lotteryCopy.buy.success", () => {
  it("lists up to 10 numbers, else the count", () => {
    expect(lotteryCopy.buy.success(["042", "117"], 10)).toBe("Bought 042, 117 for 10 cookies.");
    const ten = Array.from({ length: 10 }, (_, i) => String(i).padStart(3, "0"));
    expect(lotteryCopy.buy.success(ten, 50)).toContain("000, 001");
    expect(lotteryCopy.buy.success([...ten, "010"], 55)).toBe("Bought 11 tickets for 55 cookies.");
  });
});

describe("lotteryCopy.sheet.yourNumber", () => {
  it("uses 'blank' for unset digits", () => {
    expect(lotteryCopy.sheet.yourNumber([0, 4, null])).toBe("Your number: 0 4 blank");
    expect(lotteryCopy.sheet.yourNumber([null, null, null])).toBe("Your number: blank blank blank");
  });
});
