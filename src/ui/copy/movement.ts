/** English strings of free movement (PRE-09, D36). Seat codes come from data. */
export const movementCopy = {
  sitHere: "Sit here",
  sitHereLabel: (code: string) => `Sit here at seat ${code}`,
  backToSeat: "Back to my seat",
  backToSeatLabel: "Walk back to my seat",
  cantReach: "Can't reach",
} as const;
