import { cookieNumber, cookies, signedCookies } from "./cookies";

const count = (n: number) => (n === 1 ? "a cookie" : cookies(n));
const amount = (n: number) => `+${cookieNumber(n)}`;

/** Cookie celebration pop-up (PTS-14, D186). Wording for browser storage never says "cookie" (that word is the reward). */
export const cookieCelebrationCopy = {
  title: (total: number) => `${signedCookies(total)}!`,
  amount,
  first: (n: number) => `First check-in ${amount(n)}`,
  early: (n: number, cutoff: string | null) =>
    cutoff === null ? `Checked in early ${amount(n)}` : `Checked in before ${cutoff} ${amount(n)}`,
  pair: (first: number, early: number, cutoff: string | null) =>
    cutoff === null
      ? `First check-in ${amount(first)} and checked in early ${amount(early)}`
      : `First check-in ${amount(first)} and before ${cutoff} ${amount(early)}`,
  onDate: (date: string) => `on ${date}`,
  kudos: (name: string | null, n: number) => `${name ?? "Someone"} sent you ${count(n)}`,
  gift: (name: string | null, n: number) => `${name ?? "Someone"} gave you ${count(n)}`,
  grantSystem: (n: number) => `The system gave you ${cookies(n)}`,
  mission: (n: number) => `Mission approved ${amount(n)}`,
  /** PTS-14 (D219): a row holding 2-digit prizes names the tickets; otherwise "won +N". */
  lottery: (
    drawNo: number | null,
    n: number,
    parts?: { jackpot: number; twoDigitCount: number; twoDigitAmount: number } | null,
  ) => {
    const head = `SiLoteri draw${drawNo === null ? "" : ` #${drawNo}`}`;
    if (!parts) return `${head} won ${amount(n)}`;
    const two = `2 digits × ${parts.twoDigitCount} ${parts.twoDigitCount === 1 ? "ticket" : "tickets"} ${amount(parts.twoDigitAmount)}`;
    return parts.jackpot > 0
      ? `${head}: jackpot ${amount(parts.jackpot)}, ${two}`
      : `${head}: ${two}`;
  },
  auto: (label: string, n: number) => `${label} ${amount(n)}`,
  more: (n: number) => `and ${n} more`,
  seeHistory: "See history",
  yay: "Yay!",
  close: "Close cookie celebration",
} as const;
