/** English strings of the check-in welcome card and the floating Check in / Check out button (D36, PRE-01/02, D99). */
export const checkinPopupCopy = {
  quest: "Your next quest: show up",
  greeting: (name: string | null) => (name ? `Ready, ${name}?` : "Ready?"),
  waiting: (room: string, seat: string) =>
    `Your desk in room ${room} is waiting. Check in to unlock your room and watch your character walk to seat ${seat}.`,
  roomLabel: "Room to check in to",
  characterLabel: "Your pixel character",
  checkInEnter: "Check in & enter room",
  button: { checkIn: "Check in", checkOut: "Check out", retry: "Try again" },
} as const;
