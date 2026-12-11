/** Whether points are on for the org: `unknown` until the settings call answers. */
export type PointsGate = "unknown" | "on" | "off";

/** Fails closed: only a successful answer with `enabled: true` turns the gate on (hiding is UX only; the server enforces). */
export function gateFromSettings(
  result: { ok: true; value: { enabled: boolean } } | { ok: false },
): PointsGate {
  return result.ok && result.value.enabled === true ? "on" : "off";
}

export const isPointsOn = (gate: PointsGate): boolean => gate === "on";
