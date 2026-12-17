/** GAM-03 / GAM-05 digit-set helpers for `any_order` draws (D219). Pure; numbers are 0..999. */

export function digitsOf(n: number): string[] {
  return String(n).padStart(3, "0").split("");
}

/** The three digits ascending as a string: 581 -> "158", 105 -> "015". */
export function canonicalDigits(n: number): string {
  return digitsOf(n).sort().join("");
}

/** The integer of the sorted digits: 581 -> 158, 105 -> 15. */
export function canonicalNumber(n: number): number {
  return Number(canonicalDigits(n));
}

/** Multiset overlap of the digits of two numbers, 0..3: 115 vs 155 = 2, 158 vs 581 = 3. */
export function matchCount(a: number, b: number): number {
  const rest = digitsOf(b);
  let count = 0;
  for (const d of digitsOf(a)) {
    const i = rest.indexOf(d);
    if (i >= 0) {
      rest.splice(i, 1);
      count++;
    }
  }
  return count;
}

/**
 * GAM-02: every canonical digit set (220 ascending triples, "005", "158") with its `matchCount` against the drawn
 * number. The only copy of the multiset rule that settlement SQL joins against.
 */
export function digitSetMatches(drawn: number): { sets: string[]; matches: number[] } {
  const sets: string[] = [];
  const matches: number[] = [];
  for (let a = 0; a <= 9; a++) {
    for (let b = a; b <= 9; b++) {
      for (let c = b; c <= 9; c++) {
        const set = `${a}${b}${c}`;
        sets.push(set);
        matches.push(matchCount(Number(set), drawn));
      }
    }
  }
  return { sets, matches };
}

/**
 * Which digits of a ticket count toward its match with the drawn number, for display: `exact` marks every digit when
 * the numbers are equal; `any_order` marks the multiset overlap ("014" vs "044" -> 0 and 4). Three-digit strings.
 */
export function matchedDigitMask(
  ticket: string,
  drawn: string,
  rule: "exact" | "any_order",
): boolean[] {
  if (rule === "exact") return [...ticket].map(() => ticket === drawn);
  const rest = [...drawn];
  return [...ticket].map((d) => {
    const i = rest.indexOf(d);
    if (i < 0) return false;
    rest.splice(i, 1);
    return true;
  });
}
