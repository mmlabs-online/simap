/** English strings of the check-in welcome card and the floating Check in / Check out button (D36, PRE-01/02, D99). */
export const checkinPopupCopy = {
  quest: "Your next quest: show up",
  greeting: (name: string | null) => (name ? `Ready, ${name}?` : "Ready?"),
  waiting: (room: string, seat: string) =>
    `Your desk in room ${room} is waiting. Check in to unlock your room and watch your character walk to seat ${seat}.`,
  roomLabel: "Room to check in to",
  lobbyOption: (name: string) => `${name} (Lobby)`,
  lobbyLine: (name: string) => `Check in to ${name} (Lobby). No seat needed.`,
  characterLabel: "Your pixel character",
  checkInEnter: "Check in & enter room",
  requestCard: {
    quest: "Your next quest: get a seat",
    greeting: (name: string | null) => (name ? `Welcome, ${name}` : "Welcome"),
    intro: "You don't have a seat yet. Pick a room and choose an empty seat.",
    roomLabel: "Room to look at",
    choose: "Choose a seat",
    checkInLobby: "Check in to lobby",
    pendingLine: (seat: string, room: string) => `Request for ${seat} in ${room} is pending`,
    noRooms: "There are no rooms yet.",
  },
  button: {
    checkIn: "Check in",
    checkOut: "Check out",
    retry: "Try again",
    moveHere: "Move here",
    moveHereLabel: (name: string) => `Move here: ${name}`,
  },
} as const;
