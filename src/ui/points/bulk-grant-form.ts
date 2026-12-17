import type { BulkGrantReport } from "@/lib/points/bulk-grant";
import { pointsCopy } from "../copy/points";
import type { GrantDraft } from "./grant-form";
import type { PointsMemberResult } from "./points-member-api";
import { nextRequestId, submitOutcome } from "./request-id";

export type BulkTarget = { mode: "ids"; ids: string[] } | { mode: "all" };

export type BulkGrantBody =
  | { memberIds: string[]; amount: number; reason: string; requestId: string }
  | { all: true; amount: number; reason: string; requestId: string };

/** The POST body for a draft that passed `validateGrantForm` (same normalisation as `toGrantInput`). */
export function toBulkGrantBody(
  draft: GrantDraft,
  target: BulkTarget,
  requestId: string,
): BulkGrantBody {
  const amount = Number(draft.amount.trim());
  const reason = draft.reason.normalize("NFC").trim();
  return target.mode === "all"
    ? { all: true, amount, reason, requestId }
    : { memberIds: target.ids, amount, reason, requestId };
}

/** The total, or null when it is not a safe integer. */
export function bulkTotal(amount: number, count: number): number | null {
  const total = amount * count;
  return Number.isSafeInteger(total) ? total : null;
}

/** The confirm line ("Give 5 cookies to 42 members, 210 cookies in total."), or null when it cannot be shown. */
export function bulkConfirm(
  draft: GrantDraft,
  count: number | null,
  mode: BulkTarget["mode"],
): string | null {
  const raw = draft.amount.trim();
  if (!/^[1-9]\d*$/.test(raw) || count === null || count <= 0) return null;
  const amount = Number(raw);
  if (!Number.isSafeInteger(amount) || bulkTotal(amount, count) === null) return null;
  return mode === "all"
    ? pointsCopy.bulk.confirmAll(amount, count)
    : pointsCopy.bulk.confirm(amount, count);
}

export type BulkSendResult = PointsMemberResult<BulkGrantReport>;

/**
 * One request id per dialog (D168), kept after an unknown outcome and rotated after a definite answer. A submit while
 * another is in flight sends nothing and returns null.
 */
export function createBulkSubmitter(a: {
  send: (body: BulkGrantBody) => Promise<BulkSendResult>;
  newId: () => string;
}) {
  let requestId = a.newId();
  let busy = false;
  return {
    async submit(build: (requestId: string) => BulkGrantBody): Promise<BulkSendResult | null> {
      if (busy) return null;
      busy = true;
      try {
        const r = await a.send(build(requestId));
        requestId = nextRequestId(requestId, submitOutcome(r), a.newId);
        return r;
      } finally {
        busy = false;
      }
    },
  };
}

export type BulkResultRow = { id: string; name: string; reason: string };
export type BulkResultView = { granted: number; rows: BulkResultRow[]; more: number };

export const BULK_RESULT_ROWS = 50;

/** The result lines: names from the tick snapshot, a readable reason per code, the first 50 and "N more". */
export function bulkResultView(
  report: BulkGrantReport,
  nameOf: (id: string) => string | undefined,
  cap: number = BULK_RESULT_ROWS,
): BulkResultView {
  const reasons: Record<string, string> = pointsCopy.bulk.reasons;
  const rows = report.skipped.slice(0, cap).map((s) => ({
    id: s.id,
    name: nameOf(s.id) ?? pointsCopy.bulk.unknownMember,
    reason: reasons[s.code] ?? pointsCopy.bulk.reasonFallback,
  }));
  return { granted: report.granted, rows, more: Math.max(0, report.skipped.length - cap) };
}
