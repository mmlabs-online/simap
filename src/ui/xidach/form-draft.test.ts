import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, nextDraft } from "./form-draft";

const open = {
  kind: "open" as const,
  body: { requestId: "q", roomId: "r", minBet: 1, maxBet: 10, bank: 200 },
};
const bet = { kind: "bet" as const, roundId: "n", body: { requestId: "q", bet: 20 } };
const sent = { minBet: "1", maxBet: "10", bank: "200" };

describe("the forms' draft", () => {
  it.each(["not_enough_points", "a busy table"])(
    "after %s the fields keep what was sent, open and bet",
    () => {
      // Reopened while unanswered, then refused: nothing is pending any more.
      const held = nextDraft(EMPTY_DRAFT, "open", open);
      expect(nextDraft(held, "open", null)).toEqual({ typed: sent, bet: null });
      const betting = nextDraft(EMPTY_DRAFT, "bet", bet);
      expect(nextDraft(betting, "bet", null)).toEqual({ typed: {}, bet: "20" });
    },
  );

  it.each(["waiting", "play", "result", "ended", "closed"] as const)(
    "is emptied by %s, so the next round starts at its defaults",
    (kind) => {
      expect(nextDraft({ typed: sent, bet: "20" }, kind, null)).toBe(EMPTY_DRAFT);
    },
  );

  it("stays while the form loads", () => {
    const draft = { typed: {}, bet: "20" };
    expect(nextDraft(draft, "loading", null)).toBe(draft);
  });
});
