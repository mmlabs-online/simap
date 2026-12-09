import type { MemberDto } from "@/lib/members/types";
import { pointsReason, type GrantInput } from "@/lib/validate/points";
import { pointsCopy } from "../copy/points";
import { formatPoints } from "./history-format";

export const REASON_MAX = 200;

/** What `GET /api/points/limits` returns; Admin has `null` budget fields. */
export type GrantLimits = {
  perGrantCap: number;
  monthlyBudget: number | null;
  used: number | null;
  remaining: number | null;
};

export type GrantDraft = { amount: string; reason: string };

/** Code points of the NFC form (what the server counts), for the "n/200" counter. */
export const reasonLength = (reason: string): number => [...reason.normalize("NFC")].length;

export type GrantCheck =
  | { ok: true; amount: number; reason: string }
  | { ok: false; field: "amount" | "reason"; text: string };

/** Client-side check before the POST; the server stays the authority. `limits` null skips the cap checks. */
export function validateGrantForm(draft: GrantDraft, limits: GrantLimits | null): GrantCheck {
  const raw = draft.amount.trim();
  const amount = /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(amount)) {
    return { ok: false, field: "amount", text: pointsCopy.grant.amountInvalid };
  }
  if (limits && amount > limits.perGrantCap) {
    return {
      ok: false,
      field: "amount",
      text: pointsCopy.grant.overCap(formatPoints(limits.perGrantCap)),
    };
  }
  if (limits && limits.remaining !== null && amount > limits.remaining) {
    return {
      ok: false,
      field: "amount",
      text: pointsCopy.grant.overRemaining(formatPoints(limits.remaining)),
    };
  }
  const reason = pointsReason(draft.reason);
  if (reason === null) {
    return {
      ok: false,
      field: "reason",
      text:
        draft.reason.trim() === ""
          ? pointsCopy.grant.reasonRequired
          : pointsCopy.grant.reasonInvalid,
    };
  }
  return { ok: true, amount, reason };
}

/** The POST body for a draft that passed `validateGrantForm`. */
export function toGrantInput(draft: GrantDraft, memberId: string, requestId: string): GrantInput {
  return {
    memberId,
    amount: Number(draft.amount.trim()),
    reason: draft.reason.normalize("NFC").trim(),
    requestId,
  };
}

/** A grant only goes to an active member who has not left and has no removal pending. */
export const canGrantTo = (
  m: Pick<MemberDto, "status" | "leftOrgAt" | "removalPending">,
): boolean => m.status === "active" && m.leftOrgAt === null && !m.removalPending;

/** The limits line of the grant dialog; `noBudget` when a Manager has nothing left this month. */
export function limitsSummary(limits: GrantLimits): { text: string; noBudget: boolean } {
  const cap = formatPoints(limits.perGrantCap);
  if (limits.monthlyBudget === null) {
    return { text: pointsCopy.grant.adminSummary(cap), noBudget: false };
  }
  const remaining = limits.remaining ?? 0;
  return {
    text: pointsCopy.grant.managerSummary(
      formatPoints(remaining),
      formatPoints(limits.monthlyBudget),
      cap,
    ),
    noBudget: remaining <= 0,
  };
}
