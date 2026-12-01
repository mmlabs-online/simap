import { checkinCopy } from "./checkin";

/** English strings of the room chat and the check-in side panel (D36). Names and message bodies come from data. */
export const chatCopy = {
  panelTitle: "Room side panel",
  tabsLabel: "Room side panel tabs",
  tabChat: "Chat",
  tabWhosHere: checkinCopy.whosHereTitle,
  unreadSr: (n: number) => `${n} unread ${n === 1 ? "message" : "messages"}`,
  presentSr: (n: number) => `${n} ${n === 1 ? "person" : "people"} here`,
  messagesLabel: "Messages",
  loading: "Loading messages",
  empty: "No messages yet.",
  error: "Messages could not be loaded.",
  retry: "Try again",
  stale: "Could not refresh. Messages may be out of date.",
  loadOlder: "Load older messages",
  loadingOlder: "Loading older messages",
  olderError: "Older messages could not be loaded.",
  endOfHistory: "That is all from the last 7 days.",
  newMessages: "New messages",
  announceNew: (n: number) => `${n} new ${n === 1 ? "message" : "messages"}`,
  you: "You",
  deleted: "Message deleted",
  today: "Today",
  yesterday: "Yesterday",
} as const;
