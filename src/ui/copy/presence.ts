import { apiErrorMessage } from "./api";

/** English strings of the "Online" list and the presence view (D36). Names and seat codes come from data. */
export const presenceCopy = {
  empty: "Nobody is checked in to this room yet.",
  loading: "Loading who is here",
  error: "Who is here could not be loaded.",
  retry: "Try again",
  stale: "Could not refresh. The list may be out of date.",
  present: "Checked-in",
  notOnMap: "Not on the map",
  unnamed: "Unnamed",
  source: { self: "Self", provider: "Third-party" },
  focusLabel: (name: string, code: string, status?: string | null) =>
    `Show ${name} at seat ${code} on the map${status ? `, status ${status}` : ""}`,
  /** PRE-10 (D156): the four fixed statuses and the picker in the Online tab. */
  status: {
    label: {
      busy: "Busy",
      meeting: "In a meeting",
      lunch: "At lunch",
      focus: "Focus",
    },
    legend: "Your status",
    clear: "Clear status",
    hint: "Colleagues see it next to your name until you check out.",
  },
  /** The status refusal shown under the picker. */
  statusError: (code: string) =>
    code === "not_checked_in" ? "Check in to a room to set a status." : apiErrorMessage(code),
  /** The move refusal shown under the map. `seat_not_yours` would read as the device message in the API copy. */
  moveError: (code: string) =>
    code === "seat_not_yours"
      ? "You can only move to a seat that is yours in this room."
      : apiErrorMessage(code),
} as const;
