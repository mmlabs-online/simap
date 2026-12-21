import { GIFT_AMOUNT_MAX, GIFT_MESSAGE_MAX } from "@/lib/points/gifts";
import { giftMessage, type GiftInput } from "@/lib/validate/points";
import { pointsCopy } from "../copy/points";
import { reasonLength } from "../points/grant-form";

const copy = pointsCopy.gift;

export { GIFT_MESSAGE_MAX, reasonLength as messageLength };

export type GiftCheck =
  | { ok: true; amount: number; message: string | null }
  | { ok: false; field: "amount" | "message"; text: string };

/** Client-side check before the review step; the server stays the authority. `spend` null skips the balance check. */
export function validateGift(
  amountText: string,
  messageText: string,
  spend: number | null,
): GiftCheck {
  const raw = amountText.trim();
  const amount = /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(amount) || amount > GIFT_AMOUNT_MAX) {
    return { ok: false, field: "amount", text: copy.refusals.amountInvalid };
  }
  if (spend !== null && amount > spend) {
    return { ok: false, field: "amount", text: copy.refusals.overBalance(Math.max(0, spend)) };
  }
  const message = giftMessage(messageText);
  if (message === undefined) {
    return { ok: false, field: "message", text: copy.refusals.messageInvalid };
  }
  return { ok: true, amount, message };
}

/** The POST body for a draft that passed `validateGift`. */
export function toGiftInput(
  amountText: string,
  messageText: string,
  memberId: string,
  requestId: string,
): GiftInput {
  return {
    memberId,
    amount: Number(amountText.trim()),
    requestId,
    message: giftMessage(messageText) ?? null,
  };
}

export type GiftState = {
  spend: number | null;
  amount: string;
  message: string;
  step: "form" | "confirm" | "sent";
  submitting: boolean;
  error: string | null;
  errorField: "amount" | "message" | null;
  /** After an unknown outcome: the same request is retried, so the fields cannot change. */
  locked: boolean;
  sent: { amount: number; spend: number } | null;
};

export type GiftAction =
  | { type: "balanceLoaded"; spend: number }
  | { type: "amount"; value: string }
  | { type: "message"; value: string }
  | { type: "error"; text: string; field?: "amount" | "message" }
  | { type: "review" }
  | { type: "back" }
  | { type: "submit" }
  | { type: "sendOk"; amount: number; spend: number }
  | { type: "refused"; text: string; spend?: number }
  | { type: "unknown"; text: string };

export const initialGift: GiftState = {
  spend: null,
  amount: "",
  message: "",
  step: "form",
  submitting: false,
  error: null,
  errorField: null,
  locked: false,
  sent: null,
};

export function giftReducer(s: GiftState, a: GiftAction): GiftState {
  switch (a.type) {
    case "balanceLoaded":
      return { ...s, spend: a.spend };
    case "amount":
      return s.locked ? s : { ...s, amount: a.value, error: null, errorField: null };
    case "message":
      return s.locked ? s : { ...s, message: a.value, error: null, errorField: null };
    case "error":
      return { ...s, error: a.text, errorField: a.field ?? null };
    case "review":
      return { ...s, step: "confirm", error: null, errorField: null };
    case "back":
      return s.locked ? s : { ...s, step: "form", error: null, errorField: null };
    case "submit":
      return { ...s, submitting: true, error: null, errorField: null };
    case "sendOk":
      return {
        ...s,
        step: "sent",
        submitting: false,
        error: null,
        errorField: null,
        locked: false,
        spend: a.spend,
        sent: { amount: a.amount, spend: a.spend },
      };
    case "refused":
      return {
        ...s,
        step: "form",
        submitting: false,
        error: a.text,
        errorField: null,
        locked: false,
        spend: a.spend ?? s.spend,
      };
    case "unknown":
      return { ...s, submitting: false, error: a.text, locked: true };
  }
}
