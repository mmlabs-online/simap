/** Pet battle rules (GAM-10): moves, round damage and the end of a match. Pure code. */
export const PET_MOVES = ["attack", "guard", "special"] as const;
export type PetMove = (typeof PET_MOVES)[number];

export const isPetMove = (v: unknown): v is PetMove =>
  (PET_MOVES as readonly unknown[]).includes(v);

export type Side = "challenger" | "opponent";
export type BySide<T> = Record<Side, T>;

export const MAX_HP = 3;
export const MAX_ROUNDS = 10;
export const MISS_DAMAGE = 1;
export const MISS_LIMIT = 2;

/** What each move beats and for how much: 1 HP each, as rock, paper, scissors (D246). */
export const BEATS: Record<PetMove, { move: PetMove; damage: number }> = {
  attack: { move: "special", damage: 1 },
  guard: { move: "attack", damage: 1 },
  special: { move: "guard", damage: 1 },
};

/** Damage TAKEN by each side in one resolved round; null = no choice. */
export function roundDamage(moves: BySide<PetMove | null>): BySide<number> {
  const { challenger, opponent } = moves;
  const taken = (own: PetMove | null, other: PetMove | null) => {
    if (other === null) return 0;
    if (own === null) return MISS_DAMAGE;
    return BEATS[other].move === own ? BEATS[other].damage : 0;
  };
  return { challenger: taken(challenger, opponent), opponent: taken(opponent, challenger) };
}

export type Standing = {
  hp: BySide<number>;
  /** Rounds missed in a row. */
  misses: BySide<number>;
  /** Whether the side chose a move at any time in the match. */
  chose: BySide<boolean>;
};
export type Outcome = "win" | "forfeit" | "draw" | "void";
/** `winner` is null for draw and void. */
export type Verdict = { outcome: Outcome; winner: Side | null };

export const initialStanding = (): Standing => ({
  hp: { challenger: MAX_HP, opponent: MAX_HP },
  misses: { challenger: 0, opponent: 0 },
  chose: { challenger: false, opponent: false },
});

export function applyRound(s: Standing, moves: BySide<PetMove | null>): Standing {
  const damage = roundDamage(moves);
  const hp = (side: Side) => Math.max(0, s.hp[side] - damage[side]);
  const misses = (side: Side) => (moves[side] === null ? s.misses[side] + 1 : 0);
  const chose = (side: Side) => s.chose[side] || moves[side] !== null;
  return {
    hp: { challenger: hp("challenger"), opponent: hp("opponent") },
    misses: { challenger: misses("challenger"), opponent: misses("opponent") },
    chose: { challenger: chose("challenger"), opponent: chose("opponent") },
  };
}

/** The GAM-10 end rules, in order, after round `roundNo`; null = the match goes on. */
export function verdictAfter(s: Standing, roundNo: number): Verdict | null {
  const { hp, misses, chose } = s;
  // At most one side loses HP in a round, so both can never be at 0.
  if (hp.challenger === 0) return { outcome: "win", winner: "opponent" };
  if (hp.opponent === 0) return { outcome: "win", winner: "challenger" };

  const challengerGone = misses.challenger >= MISS_LIMIT;
  const opponentGone = misses.opponent >= MISS_LIMIT;
  if (challengerGone && opponentGone) return { outcome: "void", winner: null };
  if (challengerGone || opponentGone) {
    const gone: Side = challengerGone ? "challenger" : "opponent";
    if (!chose[gone]) return { outcome: "void", winner: null };
    return { outcome: "forfeit", winner: challengerGone ? "opponent" : "challenger" };
  }

  if (roundNo < MAX_ROUNDS) return null;
  if (hp.challenger === hp.opponent) return { outcome: "draw", winner: null };
  return { outcome: "win", winner: hp.challenger > hp.opponent ? "challenger" : "opponent" };
}
