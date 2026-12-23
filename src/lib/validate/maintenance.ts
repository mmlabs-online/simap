import type { Validated } from "./room";

/** PUT /api/org/maintenance body: exactly `{ enabled: boolean }` (SHL-08). */
export function validateMaintenancePut(body: unknown): Validated<{ enabled: boolean }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const keys = Object.keys(body);
  const { enabled } = body as { enabled?: unknown };
  if (keys.length !== 1 || keys[0] !== "enabled" || typeof enabled !== "boolean") {
    return { ok: false, field: "body" };
  }
  return { ok: true, value: { enabled } };
}
