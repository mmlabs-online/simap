import { describe, expect, it } from "vitest";
import { GIFT_AMOUNT_MAX } from "@/lib/points/gifts";
import { giftReducer, initialGift, toGiftInput, validateGift } from "./gift-form";

const ID = "11111111-1111-4111-8111-111111111111";

describe("validateGift amount", () => {
  it.each(["", "0", "-1", "1.5", "1e3", "01", String(GIFT_AMOUNT_MAX + 1)])("refuses %j", (v) => {
    expect(validateGift(v, "", 100)).toMatchObject({ ok: false, field: "amount" });
  });
  it("trims, and accepts up to the balance", () => {
    expect(validateGift(" 20 ", "", 50)).toEqual({ ok: true, amount: 20, message: null });
    expect(validateGift("50", "", 50)).toMatchObject({ ok: true, amount: 50 });
  });
  it("over the balance names it, singular and plural", () => {
    expect(validateGift("2", "", 1)).toEqual({
      ok: false,
      field: "amount",
      text: "You have only 1 cookie.",
    });
    expect(validateGift("2", "", 0)).toMatchObject({ text: "You have only 0 cookies." });
  });
});

describe("validateGift message", () => {
  it("empty and spaces are no message; NFD is normalised", () => {
    expect(validateGift("1", "", 5)).toMatchObject({ ok: true, message: null });
    expect(validateGift("1", "   ", 5)).toMatchObject({ ok: true, message: null });
    const nfd = "Cảm ơn".normalize("NFD");
    expect(validateGift("1", nfd, 5)).toMatchObject({
      ok: true,
      message: "Cảm ơn".normalize("NFC"),
    });
  });
  it("200 code points are fine, 201 and a line break are refused", () => {
    expect(validateGift("1", "😀".repeat(200), 5).ok).toBe(true);
    expect(validateGift("1", "😀".repeat(201), 5)).toMatchObject({ ok: false, field: "message" });
    expect(validateGift("1", "a\nb", 5)).toMatchObject({ ok: false, field: "message" });
  });
});

describe("toGiftInput", () => {
  it("builds the body with a trimmed NFC message or null", () => {
    expect(toGiftInput(" 20 ", "  Hi  ", ID, ID)).toEqual({
      memberId: ID,
      amount: 20,
      requestId: ID,
      message: "Hi",
    });
    expect(toGiftInput("5", " ", ID, ID).message).toBeNull();
  });
});

describe("giftReducer steps", () => {
  const loaded = giftReducer(initialGift, { type: "balanceLoaded", spend: 30 });
  it("moves form -> confirm -> form, then sent", () => {
    expect(loaded.spend).toBe(30);
    const typed = giftReducer(giftReducer(loaded, { type: "amount", value: "20" }), {
      type: "message",
      value: "Hi",
    });
    const confirm = giftReducer(typed, { type: "review" });
    expect(confirm.step).toBe("confirm");
    expect(giftReducer(confirm, { type: "back" }).step).toBe("form");
    const busy = giftReducer({ ...confirm, error: "x" }, { type: "submit" });
    expect(busy).toMatchObject({ submitting: true, error: null });
    expect(giftReducer(busy, { type: "sendOk", amount: 20, spend: 10 })).toMatchObject({
      step: "sent",
      submitting: false,
      spend: 10,
      sent: { amount: 20, spend: 10 },
    });
  });
  it("refused goes back to the form with the error and a new balance", () => {
    const busy = giftReducer({ ...loaded, step: "confirm" }, { type: "submit" });
    expect(giftReducer(busy, { type: "refused", text: "No", spend: 3 })).toMatchObject({
      step: "form",
      submitting: false,
      error: "No",
      spend: 3,
    });
  });
  it("unknown stays on confirm and locks the fields", () => {
    const busy = giftReducer({ ...loaded, step: "confirm", amount: "5" }, { type: "submit" });
    const locked = giftReducer(busy, { type: "unknown", text: "Offline" });
    expect(locked).toMatchObject({ step: "confirm", locked: true, error: "Offline" });
    expect(giftReducer(locked, { type: "amount", value: "9" })).toBe(locked);
    expect(giftReducer(locked, { type: "message", value: "x" })).toBe(locked);
    expect(giftReducer(locked, { type: "back" })).toBe(locked);
  });
});
