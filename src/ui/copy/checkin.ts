/** English strings of the check-in room view (D36). Reused by the check-in popup and presence tickets. */
export const checkinCopy = {
  title: "Home",
  roomHeading: (code: string, name: string) => `${code} - ${name}`,
  switcherLabel: "Room",
  whosHerePlaceholder: "Nobody is listed yet.",
  seatActions: {
    request: "Request this seat",
    requestLabel: (code: string) => `Request seat ${code}`,
    cancel: "Cancel request",
    cancelLabel: (code: string) => `Cancel request for seat ${code}`,
    manage: "Manage seat",
    manageLabel: (code: string) => `Manage seat ${code}`,
  },
  panelSplitter: { label: "Resize side panel" },
  retry: "Try again",
  loading: "Loading",
} as const;
