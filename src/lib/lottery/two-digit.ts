/** Expected cookies paid per ticket for each cookie of 2-digit prize (OQ-299). A display estimate, never used for payouts. */
export const TWO_DIGIT_EXPECTED_PER_COOKIE = 0.12447;

/** The average cookies per ticket the 2-digit prize adds, to one decimal (the Gaming page hint). */
export const expectedCookiesPerTicket = (prize: number): string =>
  (prize * TWO_DIGIT_EXPECTED_PER_COOKIE).toFixed(1);
