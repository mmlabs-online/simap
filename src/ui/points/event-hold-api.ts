import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { EventHold, EventHoldDto } from "@/lib/points/event-hold";
import type { PointsResult } from "./points-api";

const PATH = "/api/admin/points/event-hold";

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

/** The body's `hold`, or undefined when it is neither null nor a complete hold. */
function readHold(body: unknown): EventHold | null | undefined {
  const h = (body as Partial<EventHoldDto> | null)?.hold;
  if (h === null) return null;
  return typeof h?.id === "string" &&
    typeof h.heldAt === "string" &&
    !Number.isNaN(Date.parse(h.heldAt)) &&
    typeof h.members === "number"
    ? { id: h.id, heldAt: h.heldAt, members: h.members }
    : undefined;
}

/** Event hold calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createEventHoldApi(fetcher: ApiFetch) {
  async function call(path: string, body?: unknown): Promise<PointsResult<EventHoldDto>> {
    let res: Response;
    try {
      res = await fetcher(
        path,
        body === undefined
          ? { method: "GET" }
          : {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            },
      );
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res));
    const hold = readHold(await res.json().catch(() => null));
    return hold === undefined ? fail("internal") : { ok: true, value: { hold } };
  }

  return {
    get: () => call(PATH),
    hold: (requestId: string) => call(PATH, { requestId }),
    giveBack: (holdId: string) => call(`${PATH}/return`, { holdId }),
  };
}

export type EventHoldApi = ReturnType<typeof createEventHoldApi>;
