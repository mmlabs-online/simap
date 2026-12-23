import { apiErrorMessage } from "./api";
import { cookieNumber, cookies } from "./cookies";
import { gamingCopy } from "./gaming";

/** The refusals of opening and accepting a challenge (GAM-09), one message each. */
export type BattleRefusalCode =
  | "battles_off"
  | "points_off"
  | "no_arena"
  | "not_checked_in"
  | "not_checked_in_here"
  | "too_far"
  | "arena_busy"
  | "already_in_battle"
  | "challenge_gone"
  | "no_pet"
  | "own_challenge"
  | "stake_limit"
  | "daily_stake_limit"
  | "not_enough_points"
  | "not_allowed"
  | "not_found";

type Amounts = { cap?: number; remaining?: number };

export const battleRefusals: Record<BattleRefusalCode, (a: Amounts) => string> = {
  battles_off: () => "Pet battles are turned off.",
  points_off: () => "Cookies are not turned on for this organization.",
  no_arena: () => "This arena is closed.",
  not_checked_in: () => "Check in to this room to battle.",
  not_checked_in_here: () => "You're checked in to another room. Check in here to battle.",
  too_far: () => "Walk up to the arena to battle.",
  arena_busy: () => "The arena is busy. Wait for this battle to end.",
  already_in_battle: () => "You're already in a challenge or battle.",
  challenge_gone: () => "That challenge is no longer open. No cookies were taken.",
  no_pet: () => "Equip a pet to battle.",
  own_challenge: () => "You can't accept your own challenge.",
  stake_limit: ({ cap }) =>
    cap === undefined ? apiErrorMessage("stake_limit") : `The highest stake is ${cookies(cap)}.`,
  daily_stake_limit: ({ remaining }) =>
    remaining === undefined
      ? apiErrorMessage("daily_stake_limit")
      : remaining === 0
        ? "You've reached today's stake limit."
        : `You can stake ${cookies(remaining)} more today.`,
  not_enough_points: () => "You don't have enough cookies for this stake.",
  not_allowed: () => "This account can't join pet battles.",
  not_found: () => "This battle is no longer available.",
};

export const battleRefusalText = (f: { code: string } & Amounts): string =>
  Object.hasOwn(battleRefusals, f.code)
    ? battleRefusals[f.code as BattleRefusalCode](f)
    : apiErrorMessage(f.code);

/** Pet battle copy (GAM-08, GAM-09, GAM-11). */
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
  /** The button floating above the arena on the near member's own screen. */
  map: {
    battle: { text: "Battle", label: "Battle at the pet arena" },
    accept: { text: "Accept", label: "Accept the pet battle challenge" },
  },
  sheet: {
    titles: {
      open: "Challenge to a battle",
      accept: "Accept the challenge",
      waiting: "Waiting for an opponent",
      started: "Pet battle",
      ended: "Battle over",
      closed: "Challenge closed",
    },
    fun: "Just for fun. Cookies have no cash value.",
    close: "Close",
    yourPet: (pet: string): string => `Your pet: ${pet}`,
    balance: (n: number): string => `Balance: ${cookies(n)}`,
    left: (n: number): string => `Left to stake today: ${cookies(n)}`,
    stake: "Stake",
    lower: "Lower stake",
    raise: "Raise stake",
    lowerSign: "−",
    raiseSign: "+",
    invalidStake: "Enter a whole number of cookies, 1 or more.",
    challenge: "Challenge",
    challenging: "Challenging…",
    yourStake: (n: number): string =>
      `Your stake: ${cookies(n)}. The winner takes ${cookieNumber(2 * n)}.`,
    expires: (left: string): string => `Expires in ${left}`,
    expiring: "Expiring…",
    cancel: "Cancel challenge",
    cancelNote: "Closing this cancels the challenge.",
    challenger: (name: string, pet: string): string => `${name} challenges you with ${pet}.`,
    confirm: (n: number): string => `Stake ${cookies(n)}? The winner takes ${cookieNumber(2 * n)}.`,
    stakeAndBattle: "Stake and battle",
    accepting: "Accepting…",
    notNow: "Not now",
    noPet: "Equip a pet to battle",
    choosePet: "Choose a pet",
    started: "The battle has started.",
    ended: {
      cancelled: "Your challenge was cancelled. No cookies were taken.",
      expired: "Your challenge expired. No cookies were taken.",
      gone: "That challenge is no longer open. No cookies were taken.",
      finished: "This battle is over.",
    },
    done: "Done",
    loading: "Loading battle…",
    loadFailed: "Couldn't load the battle.",
    retry: "Try again",
    openIt: "Open it",
    chip: "Return to your battle",
  },
};
