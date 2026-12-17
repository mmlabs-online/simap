import { cookies } from "./cookies";

/** Configurations → Gaming copy (GAM-01). Cookie wording per PTS-11; no cap field (OQ-257). */
export const gamingCopy = {
  title: "Gaming",
  lead: "Set up the games your organization plays with cookies.",
  noAccess: "Only admins can change Gaming settings.",
  loading: "Loading Gaming settings…",
  retry: "Try again",
  save: "Save",
  saving: "Saving…",
  saved: "Gaming settings saved.",
  applyNote: "Changes apply from the next draw.",
  siloteri: {
    title: "SiLoteri",
    lead: "A lottery drawn on a schedule. Members buy tickets at the kiosk and pick three-digit numbers.",
    fun: "Just for fun. Cookies have no cash value.",
  },
  enabled: {
    label: "Turn SiLoteri on",
    hint: "Turning this off stops new ticket sales only. A draw that already has tickets still settles and pays out at its draw time. Nothing is cancelled or refunded.",
  },
  pointsOff: {
    hint: "Turn cookies on first",
    link: "Go to Cookies settings",
  },
  sections: {
    draw: "Draws",
    jackpot: "Jackpot",
    twoDigit: "2-digit prize",
    display: "Results",
  },
  interval: {
    label: "Draw interval",
    hint: "How often a draw happens.",
    option: (hours: number): string => (hours === 1 ? "1 hour" : `${hours} hours`),
  },
  price: {
    label: "Ticket price",
    hint: "Cookies per ticket, from 1 to 1,000.",
  },
  limit: (n: number): string =>
    `Each member can buy up to ${n.toLocaleString("en-US")} tickets per draw.`,
  jackpot: {
    label: "Starting jackpot",
    hint: "Cookies added to the jackpot when a new round starts after a win, from 0 to 100,000.",
  },
  twoDigit: {
    label: "2-digit prize",
    hint: "Cookies paid for each ticket that matches exactly 2 of the 3 drawn digits, from 0 to 10,000.",
    average: (n: string, price: number): string =>
      `On average about ${n} cookies per ticket go back to players as 2-digit prizes (price ${price}).`,
    jackpotExtra: "The jackpot is extra.",
    none: "No 2-digit prize. Only the jackpot pays.",
  },
  showNames: {
    label: "Show winner names",
    hint: "Everyone can see who won a draw.",
  },
  status: {
    heading: "Current draw",
    draw: (n: number): string => `Draw #${n}`,
    drawsAt: (time: string): string => `Draws at ${time} (UTC+7)`,
    jackpot: "Jackpot",
    jackpotValue: (n: number): string => cookies(n),
    ticketsSold: "Tickets sold",
    none: "No draw is open.",
    noneOff: "A draw opens when you turn SiLoteri on and save.",
    offPending: (n: number, time: string): string =>
      `SiLoteri is off. Draw #${n} still settles at ${time}.`,
    kiosk: (room: string): string => `Kiosk in ${room}`,
    kioskClosed: "The kiosk's room is disabled, so members cannot buy tickets.",
    noKiosk:
      "No SiLoteri kiosk is placed. Members cannot buy tickets until you place one in a room's layout.",
    roomsLink: "Go to Rooms",
  },
  errors: {
    intervalHours: "Choose one of the listed intervals.",
    ticketPrice: "Enter a whole number from 1 to 1,000.",
    startingJackpot: "Enter a whole number from 0 to 100,000.",
    twoDigitPrize: "Enter a whole number from 0 to 10,000.",
  },
};
