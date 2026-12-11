import type { ApiErrorBody } from "@/lib/api/error";
import type { MissionField } from "@/lib/points/missions";
import { apiError } from "@/server/http/respond";
import type { MissionRefusal } from "@/server/points/missions";

export const NO_STORE = { "Cache-Control": "no-store" };

/** A service refusal as its HTTP status and code; `grant_limit` carries the limit, cap and remaining budget. */
export function refusalResponse(r: MissionRefusal): Response {
  if (r.code === "grant_limit") {
    const body: ApiErrorBody = {
      error: { code: "grant_limit", limit: r.limit, cap: r.cap, remaining: r.remaining },
    };
    return Response.json(body, { status: 422, headers: NO_STORE });
  }
  return apiError(r.status, r.code);
}

type Invalid = { kind: "body" | "points" } | { kind: "mission"; field: MissionField };

/** A validator failure: 400 for a bad shape, 422 `invalid_points` or `invalid_mission` with the field. */
export function invalidResponse(v: Invalid): Response {
  if (v.kind === "mission") {
    const body: ApiErrorBody = { error: { code: "invalid_mission", field: v.field } };
    return Response.json(body, { status: 422, headers: NO_STORE });
  }
  return v.kind === "body" ? apiError(400, "invalid_request") : apiError(422, "invalid_points");
}
