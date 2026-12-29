import "server-only";
import type { ApiErrorBody } from "@/lib/api/error";
import { apiError } from "@/server/http/respond";
import type { XidachResult } from "./rounds";

const NO_STORE = { "Cache-Control": "no-store" };

export const xidachJson = (value: unknown, status = 200): Response =>
  Response.json(value, { status, headers: NO_STORE });

/** A service result as a response; `bank_limit` carries its `cap`, the opening limit its wait. */
export function xidachResponse(r: XidachResult): Response {
  if (r.ok) return xidachJson(r.value, r.status);
  if (r.code === "bank_limit") {
    const body: ApiErrorBody = { error: { code: r.code, cap: r.cap } };
    return xidachJson(body, r.status);
  }
  const res = apiError(r.status, r.code);
  if (r.code === "too_many_rounds") res.headers.set("Retry-After", String(r.retryAfterS));
  if (r.code === "unavailable") res.headers.set("Retry-After", "1");
  return res;
}
