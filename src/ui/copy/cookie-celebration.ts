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
  grant: (name: string, n: number) => `${name} gave you ${cookies(n)}`,
  grantAdmin: (n: number) => `An administrator gave you ${cookies(n)}`,
  grantSystem: (n: number) => `You were given ${cookies(n)}`,
  mission: (n: number) => `Mission approved ${amount(n)}`,
  lottery: (drawNo: number | null, n: number) =>
    `SiLoteri draw${drawNo === null ? "" : ` #${drawNo}`} won ${amount(n)}`,
  auto: (label: string, n: number) => `${label} ${amount(n)}`,
  more: (n: number) => `and ${n} more`,
  seeHistory: "See history",
  yay: "Yay!",
  close: "Close cookie celebration",
} as const;
