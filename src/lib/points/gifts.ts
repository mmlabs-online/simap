/** PTS-16 cookie gifts: pure rules and the shared DTO (no I/O). */

/** Largest amount of one gift: the `integer` column; the real limit is the sender's balance (D233). */
export const GIFT_AMOUNT_MAX = 2147483647;
/** Message length in code points, after NFC and trimming. */
export const GIFT_MESSAGE_MAX = 200;

export type GiftRefusalCode = "self_gift" | "not_found" | "not_enough_points";

/** The first refusal, in the spec order: self, recipient not an active member of the org, balance. Null = allowed. */
export function giftRefusal(input: {
  senderId: string;
  recipientId: string;
  recipient: { active: boolean } | null;
  amount: number;
  spend: number;
}): GiftRefusalCode | null {
  if (input.recipientId === input.senderId) return "self_gift";
  if (!input.recipient || !input.recipient.active) return "not_found";
  if (input.spend <= 0 || input.amount > input.spend) return "not_enough_points";
  return null;
}

export type GiftItem = {
  id: string;
  to: { id: string; displayName: string };
  amount: number;
  message: string | null;
  createdAt: string;
};

/** `POST /api/points/gifts` body; `spend` is the sender's spend balance after the gift. */
export type GiftSendResponse = { gift: GiftItem; spend: number };
