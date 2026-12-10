import type { OrgChoice } from "@/lib/identity/types";

/** What the Points tab needs to read the account's own balance in each org from the browser (PTS-08, D161). */
export type CrossOrgSource = {
  listOrgs: () => Promise<OrgChoice[]>;
  /** A one-off token for that org; it never becomes the tab's token. */
  mintForOrg: (orgId: string) => Promise<string>;
};

/** One org's outcome when the browser reads the account's own balance there (PTS-08, D161). */
export type CrossOrgOrgResult =
  | { id: string; name: string; status: "ok"; earnedAllTime: number }
  | { id: string; name: string; status: "points_off" | "failed" };

export type CrossOrgSkipped = { id: string; name: string; reason: "points_off" | "failed" };

export type CrossOrgTotal = {
  total: number;
  counted: { id: string; name: string }[];
  skipped: CrossOrgSkipped[];
};

/** Sums the account's own earned totals of the orgs that answered; the others are skipped and named. Pure. */
export function sumCrossOrg(results: CrossOrgOrgResult[]): CrossOrgTotal {
  const out: CrossOrgTotal = { total: 0, counted: [], skipped: [] };
  for (const r of results) {
    if (r.status === "ok") {
      out.total += r.earnedAllTime;
      out.counted.push({ id: r.id, name: r.name });
    } else {
      out.skipped.push({ id: r.id, name: r.name, reason: r.status });
    }
  }
  return out;
}

/** `Promise.all(items.map(fn))` with at most `limit` calls running at once; keeps the input order. */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}
