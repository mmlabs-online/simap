/** GAM-03 / GAM-05 digit-set helpers for `any_order` draws (D219). Pure; numbers are 0..999. */

function digitsOf(n: number): string[] {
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
