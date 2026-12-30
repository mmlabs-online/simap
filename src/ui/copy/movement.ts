/** English strings of free movement (PRE-09, D36). Seat codes come from data. */
export const movementCopy = {
  sitHere: "Sit here",
  sitHereLabel: (code: string) => `Sit here at seat ${code}`,
  backToSeat: "Back to my seat",
  backToSeatLabel: "Walk back to my seat",
  cantReach: "Can't reach",
  spotTaken: "Seat taken",
  youAreAtSeat: (code: string) => `You are at seat ${code}`,
  youAreInRoom: "You are in the room",
  // GAM-16 *Sitting at the table*.
  backToChair: "Back to my chair",
  backToChairLabel: "Walk back to my chair",
  cantReachChair: "Can't reach your chair",
  youAreAtTable: "You are at the xì dách table",
  chairsForPlayers: "Chairs are for players. Open or join a round to sit here.",
  otherChair: "That chair is another player's.",
  chairTaken: "A player in the new round has this chair, so you stood up.",
} as const;
