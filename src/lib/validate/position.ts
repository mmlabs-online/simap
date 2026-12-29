export type PositionWrite =
  | { kind: "move"; x: number; y: number; sit?: boolean; anySpot?: true }
  | { kind: "reset" };

export type PositionWriteParse = { ok: true; value: PositionWrite } | { ok: false };

/**
 * Shape of POST /api/rooms/[id]/position (PRE-09): `{ x, y, sit? }` with safe integers, or `{ reset: true }`.
 * `anySpot: true` (PRE-17: this place or any place of its scene) goes only with `sit: true`.
 * Unknown keys are refused. Range is checked against the room's grid by the service, not here.
 */
export function parsePositionWrite(json: unknown): PositionWriteParse {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { ok: false };
  const o = json as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.includes("reset")) {
    return keys.length === 1 && o.reset === true
      ? { ok: true, value: { kind: "reset" } }
      : { ok: false };
  }
  if (keys.some((k) => k !== "x" && k !== "y" && k !== "sit" && k !== "anySpot")) {
    return { ok: false };
  }
  const { x, y, sit } = o;
  if (typeof x !== "number" || !Number.isSafeInteger(x)) return { ok: false };
  if (typeof y !== "number" || !Number.isSafeInteger(y)) return { ok: false };
  if (keys.includes("anySpot")) {
    return o.anySpot === true && sit === true
      ? { ok: true, value: { kind: "move", x, y, sit, anySpot: true } }
      : { ok: false };
  }
  if (keys.includes("sit")) {
    if (typeof sit !== "boolean") return { ok: false };
    return { ok: true, value: { kind: "move", x, y, sit } };
  }
  return { ok: true, value: { kind: "move", x, y } };
}
