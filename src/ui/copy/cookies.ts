/** Cookie amounts with one plural rule for every template (PTS-11, D179). Pure; imports nothing. */
const MINUS = "−";
const number = new Intl.NumberFormat("en");

/** "1,250", "−3". */
export const cookieNumber = (n: number): string =>
  n < 0 ? `${MINUS}${number.format(-n)}` : number.format(n);

/** "cookie" for 1 and −1, "cookies" for everything else (0, 2, …). */
export const cookieWord = (n: number): string => (Math.abs(n) === 1 ? "cookie" : "cookies");

/** "1 cookie", "0 cookies", "−3 cookies". */
export const cookies = (n: number): string => `${cookieNumber(n)} ${cookieWord(n)}`;

/** "+5 cookies", "+0 cookies", "−3 cookies". */
export const signedCookies = (n: number): string => (n < 0 ? cookies(n) : `+${cookies(n)}`);
