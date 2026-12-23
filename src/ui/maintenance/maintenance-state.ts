import type { MaintenanceResult } from "./maintenance-api";

export type SaveOutcome =
  | { status: "saved"; enabled: boolean }
  /** `enabled`: the stored value, when it was read back. */
  | { status: "failed"; code: string; enabled?: boolean }
  | { status: "unconfirmed" };

/** Failures after which the write may still have happened: no answer, a 5xx or an unreadable error. */
const AMBIGUOUS = new Set(["unavailable", "internal"]);

/** Saves the switch. After an ambiguous failure it reads once, to show what is stored. */
export async function runSave(args: {
  enabled: boolean;
  put: (enabled: boolean) => Promise<MaintenanceResult>;
  get: () => Promise<MaintenanceResult>;
}): Promise<SaveOutcome> {
  const put = await args.put(args.enabled);
  if (put.ok) return { status: "saved", enabled: put.value };
  if (!AMBIGUOUS.has(put.code)) return { status: "failed", code: put.code };
  const got = await args.get();
  if (!got.ok) return { status: "unconfirmed" };
  return got.value === args.enabled
    ? { status: "saved", enabled: got.value }
    : { status: "failed", code: put.code, enabled: got.value };
}
