import { describe, expect, it } from "vitest";
import type { BuyTicketsResponse, NextDrawDto } from "@/lib/lottery/types";
import { lotteryCopy } from "../copy/lottery";
import type { LotteryResult } from "./lottery-api";
import { settleBuy } from "./lottery-buy-flow";

const ctx = { requestId: "old", gen: () => "new" };
const ok: BuyTicketsResponse = {
  drawId: "d1",
  drawNo: 12,
  tickets: [
    { id: "t1", number: "047", pricePaid: 5 },
    { id: "t2", number: "048", pricePaid: 5 },
  ],
  charged: 10,
  balance: 90,
};
const refuse = (
  code: string,
  extra: Partial<{ next: NextDrawDto; remaining: number }> = {},
  status = 422,
): LotteryResult<BuyTicketsResponse> => ({ ok: false, code, status, ...extra });
const next: NextDrawDto = {
  id: "d2",
  drawNo: 13,
  salesCloseAt: "2026-12-15T12:59:00Z",
  drawAt: "2026-12-15T13:00:00Z",
  ticketPrice: 5,
};

describe("settleBuy", () => {
  it("success: clears the draft, new request id, balance from the response, refetch, success message", () => {
    expect(settleBuy({ ok: true, value: ok }, ctx)).toEqual({
      message: { kind: "success", text: lotteryCopy.buy.success(2, 10) },
      refetch: true,
      readBalance: false,
      balance: 90,
      clearDraft: true,
      requestId: "new",
      target: null,
    });
  });

  it("draw_closed with next: keeps the draft, targets next, notice, refetch, new id", () => {
    const e = settleBuy(refuse("draw_closed", { next }, 409), ctx);
    expect(e).toMatchObject({
      refetch: true,
      clearDraft: false,
      requestId: "new",
      target: next,
      message: { kind: "notice", text: lotteryCopy.buy.movedToNext(13) },
    });
  });

  it("too_far / not_checked_in / not_checked_in_here / no_kiosk / lottery_off / points_off: error, refetch, draft kept", () => {
    for (const code of [
      "too_far",
      "not_checked_in",
      "not_checked_in_here",
      "no_kiosk",
      "lottery_off",
      "points_off",
    ]) {
      const e = settleBuy(refuse(code), ctx);
      expect(e.message).toEqual({ kind: "error", text: lotteryCopy.buy.errorFor(code) });
      expect(e).toMatchObject({ refetch: true, clearDraft: false, requestId: "new" });
    }
  });

  it("number_taken, ticket_cap (remaining in text), price_changed: refetch; not_enough_points: balance re-read", () => {
    for (const code of ["number_taken", "price_changed"]) {
      expect(settleBuy(refuse(code), ctx).refetch).toBe(true);
    }
    const cap = settleBuy(refuse("ticket_cap", { remaining: 3 }), ctx);
    expect(cap.refetch).toBe(true);
    expect(cap.message.text).toContain("3");
    const poor = settleBuy(refuse("not_enough_points"), ctx);
    expect(poor).toMatchObject({ readBalance: true, refetch: false, clearDraft: false });
    expect(settleBuy(refuse("internal", {}, 400), ctx).message.text).toBeTruthy();
  });

  it("unknown outcome (status null or 5xx) keeps the same request id", () => {
    for (const status of [null, 500, 503]) {
      const e = settleBuy({ ok: false, code: "unavailable", status }, ctx);
      expect(e).toMatchObject({
        requestId: "old",
        refetch: false,
        clearDraft: false,
        message: { kind: "error", text: lotteryCopy.buy.unknown },
      });
    }
  });
});
