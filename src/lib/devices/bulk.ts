/** DEV-14, D130: bulk device actions. Pure driver and types; the service writes, the route validates. */
export const BULK_MAX_IDS = 1000;
export const BULK_BODY_MAX_BYTES = 131_072;
export const BULK_BUDGET_MS = 25_000;

export type BulkAction = "assign" | "take_back" | "delete" | "return" | "transfer" | "place";

/** An item-level skip reason (not an `ApiErrorCode`): a single-device refusal code, or `busy`. */
export type BulkSkip = { id: string; code: string };

export type BulkReport = {
  action: BulkAction;
  requested: number;
  done: { id: string }[];
  skipped: BulkSkip[];
};

/** `stop` skips this device and every remaining one with `code`. */
export type BulkStep =
  | { kind: "done" }
  | { kind: "skip"; code: string }
  | { kind: "stop"; code: string };

/** Runs `step` for each id in order; past the time budget the remaining ids are skipped `busy`. */
export async function runBulk(
  ids: readonly string[],
  step: (id: string) => Promise<BulkStep>,
  opts: { budgetMs?: number; now?: () => number } = {},
): Promise<{ done: { id: string }[]; skipped: BulkSkip[] }> {
  const { budgetMs = BULK_BUDGET_MS, now = Date.now } = opts;
  const start = now();
  const done: { id: string }[] = [];
  const skipped: BulkSkip[] = [];
  let rest: string | null = null;
  for (const id of ids) {
    if (rest === null && now() - start > budgetMs) rest = "busy";
    if (rest !== null) {
      skipped.push({ id, code: rest });
      continue;
    }
    const r = await step(id);
    if (r.kind === "done") done.push({ id });
    else {
      skipped.push({ id, code: r.code });
      if (r.kind === "stop") rest = r.code;
    }
  }
  return { done, skipped };
}
