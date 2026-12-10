import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { POINTS_PAGE_DEFAULT } from "@/lib/points/history";
import type { KudosBudgetDto, KudosSendResponse, SentKudosItem } from "@/lib/points/kudos";
import type { KudosInput } from "@/lib/validate/points";
import type { PointsMemberResult, PointsPage } from "../points/points-member-api";

const fail = (code: string, status: number | null = null): PointsMemberResult<never> => ({
  ok: false,
  code,
  status,
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const isBudget = (b: unknown): b is KudosBudgetDto =>
  isRecord(b) &&
  isNum(b.weeklyBudget) &&
  isNum(b.used) &&
  isNum(b.remaining) &&
  isNum(b.points) &&
  typeof b.weekStart === "string" &&
  typeof b.resetsAt === "string";

const readBudget = (b: unknown) => (isBudget(b) ? b : undefined);
const readSend = (b: unknown): KudosSendResponse | undefined =>
  isRecord(b) && isRecord(b.kudos) && typeof b.kudos.id === "string" && isBudget(b.budget)
    ? (b as unknown as KudosSendResponse)
    : undefined;
const readSentPage = (b: unknown): PointsPage<SentKudosItem> | undefined => {
  if (!isRecord(b) || !Array.isArray(b.items)) return undefined;
  if (b.nextCursor !== null && typeof b.nextCursor !== "string") return undefined;
  return { items: b.items as SentKudosItem[], nextCursor: b.nextCursor };
};
const readViewer = (b: unknown): string | null | undefined => {
  if (!isRecord(b)) return undefined;
  if (b.member === null || b.member === undefined) return null;
  return isRecord(b.member) && typeof b.member.id === "string" ? b.member.id : undefined;
};

async function errorBody(res: Response): Promise<Record<string, unknown>> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    return isRecord(e) ? e : {};
  } catch {
    return {};
  }
}

/** Thanks calls. Every method resolves and never throws; the reason is only ever in a POST body. */
export function createKudosApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    read: (body: unknown) => T | undefined,
    init?: RequestInit,
  ): Promise<PointsMemberResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) {
      const e = await errorBody(res);
      const out: PointsMemberResult<never> = {
        ok: false,
        code: typeof e.code === "string" ? e.code : "internal",
        status: res.status,
      };
      if (isNum(e.cap)) out.cap = e.cap;
      if (isNum(e.remaining) || e.remaining === null) out.remaining = e.remaining as number | null;
      return out;
    }
    let value: T | undefined;
    try {
      value = read(await res.json());
    } catch {
      value = undefined;
    }
    return value === undefined
      ? fail("internal", res.status)
      : { ok: true, value, status: res.status };
  }

  return {
    /** The viewer's own member id; null when the account has no member row. */
    viewer: () => call<string | null>("/api/me", readViewer),
    budget: () => call("/api/kudos/budget", readBudget),
    send: (input: KudosInput) =>
      call("/api/kudos", readSend, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          memberId: input.memberId,
          reason: input.reason,
          requestId: input.requestId,
        }),
      }),
    sent: (before?: string) =>
      call(
        `/api/kudos/sent?limit=${POINTS_PAGE_DEFAULT}${before === undefined ? "" : `&before=${encodeURIComponent(before)}`}`,
        readSentPage,
      ),
  };
}

export type KudosApi = ReturnType<typeof createKudosApi>;
