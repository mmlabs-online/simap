import type { TugMode } from "@/lib/tug/match";
import { TUG_FEE, type TugEventKind, type TugOpponentId } from "@/lib/tug/rules";
import { cookies } from "./cookies";
import { gamingCopy } from "./gaming";
import { roomlayoutCopy } from "./roomlayout";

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

/** "the buffalo"; "the sleepy cat". */
const the = (id: TugOpponentId) => `the ${tugOpponentNames[id].toLowerCase()}`;

/** A warning and its act say different words; Hold to play turns "hold" into "let go". */
const CUES: Record<TugMode, Record<TugEventKind, { warn: string; act: string }>> = {
  tap: {
    nap: { warn: "Falling asleep. Get ready to tap!", act: "Asleep. Tap now!" },
    yank: { warn: "Yank coming. Hold!", act: "Yank! Hold!" },
    burst: { warn: "Burst coming. Hold!", act: "Burst! Hold!" },
    heavier: { warn: "Getting heavier. Keep tapping!", act: "Heavier. Keep tapping!" },
  },
  hold: {
    nap: { warn: "Falling asleep. Get ready to hold!", act: "Asleep. Hold now!" },
    yank: { warn: "Yank coming. Let go!", act: "Yank! Let go!" },
    burst: { warn: "Burst coming. Let go!", act: "Burst! Let go!" },
    heavier: { warn: "Getting heavier. Keep holding!", act: "Heavier. Keep holding!" },
  },
};

/** The sheet of one tug-of-war play (GAM-20, GAM-21). */
export const tugSheetCopy = {
  title: "Tug-of-war",
  choose: "Choose an opponent",
  balance: (n: number): string => `Your balance: ${cookies(n)}`,
  pays: (n: number): string => `Pays ${cookies(n)}`,
  beaten: "Beaten this week · pays nothing",
  paysNone: "Pays nothing",
  allBeaten: `You beat all five this week. Another match costs ${cookies(TUG_FEE)} and pays nothing.`,
  locked: (before: TugOpponentId): string => `Locked · beat ${the(before)} first`,
  paysNothing: (id: TugOpponentId): string =>
    `You already beat ${the(id)} this week. This match pays nothing.`,
  pay: `Pay ${cookies(TUG_FEE)}`,
  paying: "Starting…",
  fun: "Just for fun. Cookies have no cash value.",
  hold: { label: "Hold to play", hint: "Hold to pull, let go to brace. No fast tapping." },
  howTo: {
    tap: "Tap to pull. Hold to stop a hard pull.",
    hold: "Hold to pull. Let go to stop a hard pull.",
  } satisfies Record<TugMode, string>,
  tips: {
    cat: "Pull hard while it sleeps.",
    buffalo: "When its head goes down, brace.",
    monkey: "Brace when it bursts. Pull in the pauses.",
    elephant: "It gets heavier. Get ahead early.",
    dragon: "It sleeps, yanks and bursts. Watch the word.",
  } satisfies Record<TugOpponentId, string>,
  loading: "Loading…",
  loadFailed: "We could not load this.",
  retry: "Try again",
  /** Why Pay is off, and the refusals that have the sheet's own words. */
  blocked: {
    not_enough_points: `You need ${cookies(TUG_FEE)} to play.`,
    not_allowed: "This account can't play.",
    already_playing: "Your last match is not over yet.",
  } as Record<string, string>,
  getReady: "Get ready",
  go: "Go!",
  seconds: (n: number): string => `${n} s`,
  timeLeft: "Time left",
  you: "You",
  button: {
    tap: "Tap to pull · hold to brace",
    hold: "Hold to pull · let go to brace",
  } satisfies Record<TugMode, string>,
  braced: "Braced",
  cue: CUES,
  announceGo: (s: number): string => `Go. ${s} seconds.`,
  checking: "Checking the result…",
  won: "You won!",
  wonReward: (n: number): string => `You won! +${cookies(n)}`,
  wonNothing: (id: TugOpponentId): string => `No cookies: you already beat ${the(id)} this week.`,
  lost: (id: TugOpponentId): string => `The ${tugOpponentNames[id].toLowerCase()} won.`,
  spent: `${cookies(TUG_FEE)} spent.`,
  /** The client's own failures of a result, and the server's where the sheet has its own words. */
  unconfirmed: {
    title: "We could not confirm the result.",
    detail:
      "If it did not reach us, the match did not count and the fee is not returned. Check your cookie history.",
  },
  lateStart: {
    title: "The start was confirmed too late.",
    detail: `This match is lost and the ${cookies(TUG_FEE)} are not returned.`,
  },
  notFound: "We could not find this match. Check your cookie history.",
  feeKept: "The fee is not returned.",
  sendingAgain: {
    title: "No answer yet. Trying again.",
    detail: "Do not close or reload simap. You can close this sheet.",
  },
  close: "Close",
  unconfirmedStart: "We could not confirm the start. Trying again…",
  payOnce: "Try again: you pay only once.",
  reload: "Reload",
  lastMatch: (s: number): string => `Try again in ${s} s.`,
  checkIn: "Check in to this room to play.",
  walkUp: "Walk up to the machine.",
  noMachine: "This machine is no longer available.",
  leave: {
    title: "Leave this match?",
    text: `You lose the match and the ${cookies(TUG_FEE)}. The match goes on while you decide.`,
    startTitle: "Stop trying?",
    startText: `If the match started, the ${cookies(TUG_FEE)} are lost.`,
    stay: "Keep playing",
    keepTrying: "Keep trying",
    leave: "Leave",
  },
  again: "Play again",
  done: "Done",
};

/** The dev demo of the sheet (`/dev/tug` and `pnpm demo:tug`). */
export const tugDemoCopy = {
  connection: "Connection",
  connections: {
    open: "Good",
    "lost-start": "Start answer lost",
    "late-start": "Start confirmed too late",
    "lost-result": "Result answer lost",
    "no-result": "Result never answers",
    outdated: "Old version",
    busy: "Last match not over",
    refused: "Machine busy",
    failed: "Match closed",
    ladder: "Ladder",
    beaten: "All beaten",
    poor: "No cookies",
    event: "Event ranking",
  },
  title: "Tug-of-war demo",
  lead: "The real sheet and the real rules, with no server: nothing is paid and nothing is saved.",
  play: "Play",
  matches: "Your matches, newest first",
  none: "None yet.",
  result: (no: number, opponent: TugOpponentId, won: boolean): string =>
    `${no}. ${tugOpponentNames[opponent]}: ${won ? "won" : "lost"}`,
  length: (seconds: number, hold: boolean): string =>
    `in ${seconds.toFixed(1)} s${hold ? " (Hold to play)" : ""}.`,
  pulls: (pulls: number, perSecond: number, braces: number): string =>
    `Pulls ${pulls} (${perSecond.toFixed(1)} a second), braces ${braces}.`,
  warnings: (answered: number, warnings: number, napsUsed: number, naps: number): string =>
    `Warnings answered in time ${answered} of ${warnings}` +
    `${naps > 0 ? `, naps used ${napsUsed} of ${naps}` : ""}.`,
};

/** The machines on the room map (GAM-21). A member without a name shows the unnamed word. */
export const tugMapCopy = {
  label: (name: string): string => name || roomlayoutCopy.presence.unnamed,
  /** The button on the near member's own screen, and its accessible name. */
  play: "Play",
  playName: "Play tug-of-war",
  /** After the winner's name, which is cut first. */
  beat: (id: TugOpponentId): string => ` beat ${the(id)}!`,
  won: (name: string, id: TugOpponentId): string => `${tugMapCopy.label(name)} beat ${the(id)}!`,
  playing: (name: string, id: TugOpponentId): string =>
    `Tug-of-war machine: ${tugMapCopy.label(name)} is playing ${the(id)}.`,
};
