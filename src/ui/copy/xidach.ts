import { gamingCopy } from "./gaming";

/** Configurations → Gaming copy of the GAM-13 game. Its name stays Vietnamese (D255). */
export const xidachSettingsCopy = {
  title: "Xì dách",
  lead: "Vietnamese blackjack at a table on the map. The member who opens a round is the banker and sets the bet range. There is no maximum bet.",
  enabled: {
    label: "Turn xì dách on",
    hint: "Turning this off stops new rounds and bets. A round that already has a bet finishes and pays out.",
  },
  tables: {
    heading: "Tables",
    open: (codes: string[]): string =>
      `${codes.length === 1 ? "Table" : "Tables"} in ${codes.join(", ")}`,
    closed: (codes: string[]): string => `Closed, room disabled: ${codes.join(", ")}`,
    none: "No xì dách table is placed. Nobody can play until you place one in a room's layout.",
    allClosed: "Every room with a table is disabled, so nobody can play.",
    roomsLink: gamingCopy.status.roomsLink,
  },
  eventRunning: "The event ranking is on. No new round can open until it is turned off.",
  loading: "Loading Xì dách settings…",
  saved: "Xì dách settings saved.",
  retry: gamingCopy.retry,
  save: gamingCopy.save,
  saving: gamingCopy.saving,
  pointsOff: gamingCopy.pointsOff,
};
