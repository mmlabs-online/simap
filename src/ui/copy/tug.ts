import { TUG_FEE, type TugOpponentId } from "@/lib/tug/rules";
import { cookies } from "./cookies";
import { gamingCopy } from "./gaming";

/** The five tug-of-war opponents (GAM-19). */
export const tugOpponentNames: Record<TugOpponentId, string> = {
  cat: "Sleepy cat",
  buffalo: "Buffalo",
  monkey: "Monkey",
  elephant: "Elephant",
  dragon: "Dragon",
};

const room = (r: { code: string; machines: number }) =>
  `${r.code} (${r.machines} ${r.machines === 1 ? "machine" : "machines"})`;

/** Configurations → Gaming copy of the GAM-18 game. */
export const tugSettingsCopy = {
  title: "Tug-of-war",
  lead: "An arcade machine for one member. Tap to pull the rope, hold to brace. Each opponent pays once a week per member.",
  fee: `One play costs ${cookies(TUG_FEE)}`,
  enabled: {
    label: "Turn tug-of-war on",
    hint: "Turning this off stops new plays. A play that is already running finishes and pays.",
  },
  rewards: { heading: "Rewards" },
  rooms: {
    heading: "Machines",
    open: (rooms: { code: string; machines: number }[]): string =>
      `In ${rooms.map(room).join(", ")}`,
    closed: (rooms: { code: string; machines: number }[]): string =>
      `Closed, room disabled: ${rooms.map(room).join(", ")}`,
    none: "No tug-of-war machine is placed. Nobody can play until you place one in a room's layout.",
    allClosed: "Every room with a machine is disabled, so nobody can play.",
    roomsLink: gamingCopy.status.roomsLink,
  },
  eventRunning: "The event ranking is on. Nobody can play until it is turned off.",
  loading: "Loading tug-of-war settings…",
  saved: "Tug-of-war settings saved.",
  retry: gamingCopy.retry,
  save: gamingCopy.save,
  saving: gamingCopy.saving,
  pointsOff: gamingCopy.pointsOff,
};
