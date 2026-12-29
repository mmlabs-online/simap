/** Bodies of the tug-of-war endpoints (GAM-20): exact keys, canonical uuids, whole tiles from 0. */
import { TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";
import { isCanonicalUuid } from "./uuid";

export type StartPlayInput = {
  requestId: string;
  roomId: string;
  x: number;
  y: number;
  opponent: TugOpponentId;
  rulesVersion: number;
};
/** `input` is checked by the replay, so a bad list is 422 and not 400. */
export type PlayResultInput = { hold: boolean; input: unknown[] };

type Result<T> = { ok: true; value: T } | { ok: false };
const BAD = { ok: false } as const;

function exact(body: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  if (Object.keys(o).length !== keys.length || !keys.every((k) => Object.hasOwn(o, k))) return null;
  return o;
}

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isOpponent = (v: unknown): v is TugOpponentId => TUG_OPPONENTS.some((o) => o.id === v);

export function validateStartPlay(body: unknown): Result<StartPlayInput> {
  const o = exact(body, ["requestId", "roomId", "x", "y", "opponent", "rulesVersion"]);
  if (!o || !isCanonicalUuid(o.requestId) || !isCanonicalUuid(o.roomId)) return BAD;
  if (!whole(o.x) || !whole(o.y) || !whole(o.rulesVersion) || !isOpponent(o.opponent)) return BAD;
  const { requestId, roomId, x, y, opponent, rulesVersion } = o;
  return { ok: true, value: { requestId, roomId, x, y, opponent, rulesVersion } };
}

export function validatePlayResult(body: unknown): Result<PlayResultInput> {
  const o = exact(body, ["hold", "input"]);
  if (!o || typeof o.hold !== "boolean" || !Array.isArray(o.input)) return BAD;
  return { ok: true, value: { hold: o.hold, input: o.input } };
}
