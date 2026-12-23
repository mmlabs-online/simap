import { gamingCopy } from "./gaming";

/** Pet battle copy (GAM-08). */
export const petBattleCopy = {
  title: "Pet battles",
  lead: "Two members' pets fight at an arena on the map. Both stake the same number of cookies and the winner takes them all.",
  loading: "Loading Pet battles settings…",
  retry: gamingCopy.retry,
  save: gamingCopy.save,
  saving: gamingCopy.saving,
  saved: "Pet battle settings saved.",
  enabled: {
    label: "Turn pet battles on",
    hint: "Turning this off stops new battles. A battle that is already running finishes and pays out.",
  },
  pointsOff: gamingCopy.pointsOff,
  stakes: "Stakes",
  maxStake: {
    label: "Highest stake",
    hint: "Cookies each member can stake in one battle, from 1 to 1,000.",
  },
  dailyCap: {
    label: "Daily stake cap",
    hint: "Cookies one member can stake in a day, from 1 to 10,000. Not below the highest stake.",
  },
  errors: {
    maxStake: "Enter a whole number from 1 to 1,000.",
    dailyStakeCap: "Enter a whole number from 1 to 10,000.",
    capBelowStake: "The daily cap can't be below the highest stake.",
  },
  arenas: {
    heading: "Arenas",
    open: (rooms: string[]): string =>
      `${rooms.length === 1 ? "Arena" : "Arenas"} in ${rooms.join(", ")}`,
    closed: (rooms: string[]): string => `Closed, room disabled: ${rooms.join(", ")}`,
    none: "No pet arena is placed. Nobody can battle until you place one in a room's layout.",
    allClosed: "Every room with an arena is disabled, so nobody can battle.",
    roomsLink: gamingCopy.status.roomsLink,
  },
};
