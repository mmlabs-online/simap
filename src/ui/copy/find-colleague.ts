/** PRE-12 Find a colleague (D36). */
export const findColleagueCopy = {
  label: "Find a colleague",
  placeholder: "Find a colleague by name",
  listLabel: "Colleagues",
  noSeat: "No seat",
  checkedIn: "Checked in today",
  notIn: "Not in today",
  checkInUnknown: "Check-in unknown",
  partial: "Some rooms could not be checked. Results may be incomplete.",
  loading: "Searching…",
  empty: "No colleague with that name",
  error: "Could not search. Try again.",
  seatOf: (room: string, seat: string) => `${room} · ${seat}`,
  lobbyOf: (name: string) => `${name} (Lobby)`,
  announceLobby: (name: string) => `Showing ${name} (Lobby)`,
  announce: (seat: string, room: string) => `Showing seat ${seat} in room ${room}`,
} as const;
