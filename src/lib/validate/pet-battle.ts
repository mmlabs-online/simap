/** Bodies of the pet battle endpoints (GAM-09): exact keys, canonical uuids. */
import { MAX_ROUNDS, isPetMove, type PetMove } from "@/lib/pet-battle/rules";
import { PET_BATTLE_RANGES } from "@/lib/pet-battle/settings";
import { isCanonicalUuid } from "./uuid";

export type OpenBattleInput = { requestId: string; roomId: string; stake: number };
export type AcceptBattleInput = { requestId: string };
export type BattleMoveInput = { round: number; move: PetMove };

type Result<T> = { ok: true; value: T } | { ok: false };
const BAD = { ok: false } as const;

function exact(body: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  if (Object.keys(o).length !== keys.length || !keys.every((k) => Object.hasOwn(o, k))) return null;
  return o;
}

const intIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export function validateOpenBattle(body: unknown): Result<OpenBattleInput> {
  const o = exact(body, ["requestId", "roomId", "stake"]);
  const [min, max] = PET_BATTLE_RANGES.maxStake;
  if (!o || !isCanonicalUuid(o.requestId) || !isCanonicalUuid(o.roomId)) return BAD;
  if (!intIn(o.stake, min, max)) return BAD;
  return { ok: true, value: { requestId: o.requestId, roomId: o.roomId, stake: o.stake } };
}

export function validateAcceptBattle(body: unknown): Result<AcceptBattleInput> {
  const o = exact(body, ["requestId"]);
  if (!o || !isCanonicalUuid(o.requestId)) return BAD;
  return { ok: true, value: { requestId: o.requestId } };
}

export function validateBattleMove(body: unknown): Result<BattleMoveInput> {
  const o = exact(body, ["round", "move"]);
  if (!o || !intIn(o.round, 1, MAX_ROUNDS) || !isPetMove(o.move)) return BAD;
  return { ok: true, value: { round: o.round, move: o.move } };
}
