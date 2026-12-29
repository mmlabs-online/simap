import { intervalWording } from "@/lib/lottery/interval";
import { cookieNumber, cookieWord, cookies, signedCookies } from "./cookies";

/** Copy for the Cookie rules page (PTS-13, D185). Amounts use the one plural rule of `./cookies` (PTS-11). */
export const cookieRulesCopy = {
  title: "Cookie rules",
  intro: "What earns and costs cookies in your organization right now.",
  sections: {
    earn: "How to earn cookies",
    costs: "What costs cookies",
    fairPlay: "Fair play",
  },
  off: {
    title: "Cookies are turned off",
    body: "Cookie rules are available while cookies are turned on for your organization.",
  },
  retry: "Try again",
  rewardLabel: "Reward:",
  priceLabel: "Price:",
  free: "free",
  reward: signedCookies,
  price: cookies,
  priceRange: (min: number, max: number): string =>
    min === max ? cookies(min) : `${cookieNumber(min)}–${cookieNumber(max)} ${cookieWord(max)}`,
  noAutoRules: "No automatic rules are on right now.",
  earn: {
    checkin: {
      label: "Your first check-in of the day",
      details: ["Once per work day (UTC+7)."],
    },
    checkinEarly: {
      label: (time: string) => `First check-in of the day before ${time} (UTC+7)`,
      onTop: "On top of the first check-in reward.",
      honour: "Counts on the honour system.",
    },
    deviceReturn: {
      label: "An Admin confirms your device return on or before its expiry date",
      details: ["An approved extension counts.", "Devices with no expiry date do not count."],
    },
    profile: {
      label: "Complete your profile",
      details: [
        "Change your display name, add a profile photo and save your character.",
        "One time only.",
      ],
    },
    kudos: {
      label: "A colleague sends you a cookie",
      budget: (n: number) =>
        `You can send a cookie ${n} ${n === 1 ? "time" : "times"} per week (Monday to Sunday).`,
      pair: (n: number) =>
        `The same two people can exchange at most ${n} ${n === 1 ? "send" : "sends"} per week.`,
      free: "Sending costs you nothing.",
    },
    gift: { label: "A colleague gives you some of their cookies" },
    missions: {
      label: "Do a mission and a Manager approves it",
      reward: "The reward is set per mission.",
      link: "See open missions",
      none: "No open missions right now",
      open: (n: number) => `${n} open ${n === 1 ? "mission" : "missions"}`,
      more: (n: number) => `More than ${n} open missions`,
    },
    grants: {
      label: "A Manager or Admin can give you cookies for help, with a reason",
    },
  },
  costs: {
    queue: "Add a track to the lounge queue",
    upload: "Upload an MP3 and queue it",
    uploadSplit: (upload: string, queue: string) => `Upload ${upload} + queue ${queue}`,
    skip: "Skip someone else's playing track",
    skipOwn: "Skip your own track",
    lottery: {
      label: "Buy SiLoteri tickets at the kiosk",
      interval: (m: number) => `A draw ${intervalWording(m)}`,
      /** PTS-13 (D219): the 2-digit part only while its prize is above 0. */
      rule: (twoDigitPrize: number) =>
        twoDigitPrize > 0
          ? `Match all 3 digits in any order to share the jackpot; match exactly 2 to win ${twoDigitPrize.toLocaleString("en-US")} cookies.`
          : "Match all 3 digits in any order to share the jackpot.",
      notEarned: "Prizes are not earnings.",
    },
    battle: {
      label: "Battle another member's pet at an arena",
      stakes: (max: number) =>
        `Both stake the same, ${max === 1 ? cookies(1) : `1 to ${cookies(max)}`}, and the winner takes both stakes; a draw returns them.`,
      dailyCap: (cap: number) => `You can stake up to ${cookies(cap)} a day (UTC+7).`,
    },
    xidach: {
      label: "Play a round of xì dách at a table",
      details: [
        "The member who opens a round is the banker and sets the bet range. Everyone else plays against the banker.",
        "A winning hand pays 1 × the bet; ngũ linh, xì dách and xì bàng pay 2 × the bet. The same applies when the banker wins.",
        "2 × your bet is held until the round ends. That is the most you can lose. The banker's bank is held too.",
        "A tie moves nothing.",
      ],
    },
    tug: {
      label: "Play a match on a tug-of-war machine",
      rewards: (list: string) => `A win pays: ${list}.`,
      weekly: "Each opponent pays once a week (Monday to Sunday, UTC+7).",
    },
    gift: {
      label: "Give cookies to a colleague",
      details: "Any amount up to your balance, with an optional message.",
    },
    shop: {
      label: "Unlock wardrobe items",
      pricedItems: (n: number) => `${n} priced ${n === 1 ? "item" : "items"}`,
      allFree: "All wardrobe items are free.",
      permanent: "Unlocks are permanent and final.",
      link: "Open the character picker",
    },
  },
  refunds: {
    label: "Refunds",
    skipped:
      "If someone else skips your track, you get back half of what you paid to queue it, rounded up.",
    removed:
      "If your track is removed before it plays (by an Admin, the track removed, the room closed, or the day ends), you get back all you paid to queue it.",
    whilePlaying:
      "If it is removed or the day ends while it plays, you get back half of what you paid to queue it, rounded up.",
    restart: "A server restart clears the queue without a refund.",
    upload: "The upload price is not refunded.",
  },
  fairPlay: {
    noTrade: "Cookies cannot be bought, sold or turned into money.",
  },
};
