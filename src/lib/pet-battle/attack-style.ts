/**
 * How the winner's pet attacks in a revealed round (GAM-11 *The fight*, D249): picked from the match id and the round
 * number, both public before the round, so every viewer sees the same style and it says nothing about a move. Never
 * the same twice in a row, and no state is kept: a reload and a late viewer compute the same. Pure code.
 */
import { fnv1a } from "@/lib/sprites/avatar";

export const ATTACK_STYLES = ["headbutt", "pounce", "dash"] as const;
export type AttackStyle = (typeof ATTACK_STYLES)[number];

/** The MurmurHash3 finaliser: the low bits of `fnv1a` alone only follow the low bits of the characters. */
function fmix32(h: number): number {
  let x = h;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** The style of round `no` (from 1) of the match `battleId`. */
export function attackStyle(battleId: string, no: number): AttackStyle {
  const pick = (n: number) => fmix32(fnv1a(`${n}:${battleId}`));
  let s = pick(1) % 3;
  for (let n = 2; n <= no; n++) s = (s + 1 + (pick(n) % 2)) % 3;
  return ATTACK_STYLES[s]!;
}
