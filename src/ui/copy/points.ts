import { rankingCopy } from "./ranking";
import type { PointsSource } from "@/lib/points/sources";
import type { BulkGrantSkipCode } from "@/lib/points/bulk-grant";
import { cookieNumber, cookies } from "./cookies";

const members = (n: number): string => `${cookieNumber(n)} ${n === 1 ? "member" : "members"}`;

export const pointsCopy = {
  title: "Cookies",
  lead: "Turn cookies on or off and set how many cookies each rule gives.",
  noAccess: "Only admins can change Cookies settings.",
  loading: "Loading Cookies settings…",
  retry: "Try again",
  save: "Save",
  saving: "Saving…",
  saved: "Cookies settings saved.",
  sections: {
    master: "Cookies",
    event: "Event",
    rules: "Automatic cookies",
    cutoff: "Early check-in cutoff",
    kudos: "Send a cookie",
    music: "Music",
    limits: "Manager and Admin limits",
  },
  master: {
    label: "Turn cookies on for this organization",
    hint: "When off, every cookie control is hidden for every member and nothing is earned or spent. All data is kept.",
  },
  eventRanking: {
    label: "Show the event ranking",
    hint: "Replaces the ranking boards with two event boards: the cookies each member has now, and cookies received from colleagues since Dec 24, 2026, 00:00 (UTC+7). Turn it off to show the normal boards again. No cookies change. Needs cookies turned on.",
  },
  /** D242: the Admin card that holds every member's cookies for an event and returns them. */
  eventHold: {
    title: "Event cookies",
    lead: "Set every member's cookies to 0 for an event and give the same amounts back after it. Needs cookies turned on.",
    notHeld: "No cookies are held.",
    held: (date: string, count: number) => `Held since ${date}: ${members(count)}.`,
    holdButton: "Hold all cookies",
    returnButton: "Return cookies",
    nobody: "No member has cookies to hold.",
    holdDialog: {
      title: "Hold all cookies",
      body: "Every member's balance becomes 0, Admins included, until you return the cookies. Cookies earned after this are theirs to keep. Members are not notified.",
      submit: "Hold all cookies",
      submitting: "Holding…",
    },
    returnDialog: {
      title: "Return cookies",
      body: "Each member gets back exactly the cookies that were held. Cookies earned since then stay.",
      submit: "Return cookies",
      submitting: "Returning…",
    },
  },
  rules: {
    pointsLabel: "Cookies",
    checkinFirst: {
      label: "First check-in",
      hint: "Awarded once a day for a member's first check-in. Off by default.",
    },
    checkinEarly: {
      label: "Early check-in bonus",
      hint: "Extra cookies on top of the First check-in, for a first check-in before the cutoff time. Paid even when the First check-in rule is off.",
    },
    deviceReturnOnTime: {
      label: "Device returned on time",
      hint: "Awarded when a borrowed device is returned on time.",
    },
    profileComplete: {
      label: "Profile complete",
      hint: "Awarded once when a member completes their profile.",
    },
  },
  cutoff: {
    label: "Early check-in cutoff (UTC+7)",
    hint: "Members whose first check-in of the day is before this time (UTC+7) earn the early check-in cookies. Times are in 15-minute steps.",
  },
  kudosNote:
    "Members send a cookie from the Members page, the Online list, seat details and room chat.",
  kudos: {
    points: {
      label: "Cookies per send",
      hint: "Cookies a member receives each time someone sends them a cookie.",
    },
    weeklyBudget: {
      label: "Sends per member per week",
      hint: "How many times a member can send a cookie each week (Monday to Sunday, UTC+7). 0 or more.",
    },
    pairLimit: {
      label: "Send limit per pair",
      hint: "Most sends two members can exchange per week (Monday to Sunday, UTC+7), both directions together. 1 or more.",
    },
  },
  music: {
    note: "Cookies a member pays in the lounge. Only while cookies are on. 0 means free.",
    upload: { label: "Upload price", hint: "Cookies to upload a track. 0 to 1000." },
    queue: { label: "Queue price", hint: "Cookies to queue a track. 0 to 1000." },
    skip: { label: "Skip price", hint: "Cookies to skip the playing track. 0 to 1000." },
    free: "Free: no cookies are charged.",
  },
  limits: {
    managerGrantCap: {
      label: "Manager limit per grant",
      hint: "Most cookies a Manager can grant at once. Not above the Admin limit or the weekly budget.",
    },
    managerWeeklyBudget: {
      label: "Manager weekly budget",
      hint: "Most cookies a Manager can grant per week (Monday to Sunday, UTC+7), grants and mission approvals together. 0 means Managers cannot grant.",
    },
    adminGrantCap: {
      label: "Admin limit per grant",
      hint: "Most cookies an Admin can grant at once.",
    },
  },
  errors: {
    whole: (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`,
    wholeAtLeast: (min: number) => `Enter a whole number, ${min} or more (at most 2,147,483,647).`,
    managerOverAdmin: "The Manager limit cannot be above the Admin limit.",
    managerOverBudget: "The Manager limit cannot be above the Manager weekly budget.",
  },
  tab: {
    title: "Cookies",
    spendLabel: "Cookies to spend",
    earnedMonthLabel: "Cookies earned this month",
    notEvaluated: "Cookies are for fun and are never used to evaluate your work",
    browserNote: "simap cookies are rewards from your team, not browser cookies.",
    loading: "Loading your cookies…",
    retry: "Try again",
  },
  crossOrg: {
    region: "Cookies across all my organizations",
    total: (n: number) => `All my orgs: ${cookies(n)} earned`,
    loading: "Adding up your cookies in each organization…",
    skippedLead: "Not counted:",
    pointsOff: "cookies off",
    failed: "could not be read",
    error: "Could not add up your cookies across organizations.",
    retry: "Try again",
  },
  history: {
    otherSource: "Other",
    lotteryTicket: (number: string, drawNo: number) =>
      `SiLoteri ticket ${number} · draw #${drawNo}`,
    /** PTS-05 (D219): a prize row with 2-digit tickets names its parts. */
    lotteryPrize: (
      drawNo: number,
      parts?: { jackpot: number; twoDigitCount: number; twoDigitAmount: number } | null,
    ) => {
      const base = `SiLoteri prize · draw #${drawNo}`;
      if (!parts) return base;
      const tickets = `${parts.twoDigitCount} ${parts.twoDigitCount === 1 ? "ticket" : "tickets"}`;
      return parts.jackpot > 0
        ? `${base} (jackpot ${cookieNumber(parts.jackpot)} + 2 digits × ${tickets} ${cookieNumber(parts.twoDigitAmount)})`
        : `${base} (2 digits × ${tickets})`;
    },
    title: "History",
    zone: "(UTC+7)",
    empty: "No cookies yet. Cookies you earn or receive will show up here.",
    loadMore: "Load more",
    loadingMore: "Loading…",
    showing: (n: number) => `Showing ${n} ${n === 1 ? "entry" : "entries"}`,
    reversed: "Reversed",
    reversesEarlier: "Reverses an earlier entry",
    fromPerson: (name: string) => `From ${name}`,
    fromAdmin: "From an administrator",
    fromSystem: "From the system",
    reverse: "Reverse",
    reverseLabel: (amount: number, source: string, date: string) =>
      `Reverse ${cookies(amount)}, ${source}, ${date}`,
    plus: (n: number) => `plus ${cookies(n)}`,
    minus: (n: number) => `minus ${cookies(n)}`,
    cookieFrom: (name: string) => `Cookie from ${name}`,
    giftTo: (name: string) => `Gift to ${name}`,
    giftFrom: (name: string) => `Gift from ${name}`,
    /** GAM-12: a pet battle row, "Pet battle won · vs Lan". */
    versus: (label: string, name: string) => `${label} · vs ${name}`,
    /** GAM-17: the parts of a card game row, joined with " · ", in the third person for the member and an Admin. */
    xidach: {
      someone: "a colleague",
      banker: (name: string) => `banker ${name}`,
      asBanker: "as banker",
      players: (names: string[]) => `with ${names.join(", ")}`,
      noBets: "no bets",
      won: (n: number, name: string) => `won ${cookieNumber(n)} from ${name}`,
      lost: (n: number, name: string) => `lost ${cookieNumber(n)} to ${name}`,
      tie: (name: string) => `tie with ${name}`,
      lostAll: (n: number) => `lost ${cookieNumber(n)}`,
    },
  },
  sources: {
    checkin: "First check-in",
    checkin_early: "Early check-in bonus",
    device_return_on_time: "Device returned on time",
    profile_complete: "Profile complete",
    mission: "Mission",
    kudos: "Cookie from a colleague",
    grant: "Grant",
    reversal: "Reversal",
    purchase: "Purchase",
    music_upload: "Track upload",
    music_queue: "Track queued",
    music_skip: "Skipped a track",
    music_refund: "Track refund",
    lottery_ticket: "SiLoteri ticket",
    lottery_prize: "SiLoteri prize",
    gift_sent: "Cookies given",
    gift_received: "Cookies received",
    battle_stake: "Pet battle stake",
    battle_payout: "Pet battle won",
    battle_refund: "Pet battle returned",
    event_hold: "Held for the event",
    event_return: "Returned after the event",
    xidach_hold: "Xì dách held",
    xidach_return: "Xì dách returned",
    tug_play: "Tug-of-war play",
    tug_reward: "Tug-of-war won",
  } satisfies Record<PointsSource, string>,
  grant: {
    button: "Grant",
    buttonLabel: (name: string) => `Grant cookies to ${name}`,
    title: "Grant cookies",
    pointsLabel: "Cookies",
    reasonLabel: "Reason",
    reasonHint: "Up to 200 characters. The member sees this reason.",
    counter: (n: number, max: number) => `${n}/${max}`,
    submit: "Grant",
    submitting: "Granting…",
    limitsLoading: "Loading your limits…",
    managerSummary: (remaining: number, budget: number, cap: number) =>
      `Remaining this week: ${cookieNumber(remaining)} of ${cookies(budget)}. Up to ${cookies(cap)} per grant.`,
    adminSummary: (cap: number) => `Up to ${cookies(cap)} per grant. No weekly limit.`,
    noBudget: "No weekly budget left.",
    notice: (amount: number, name: string) => `Granted ${cookies(amount)} to ${name}.`,
    amountInvalid: "Enter a whole number of cookies, 1 or more.",
    overCap: (cap: number) => `A single grant can be at most ${cookies(cap)}.`,
    overRemaining: (remaining: number) => `You have ${cookies(remaining)} left this week.`,
    reasonRequired: "Enter a reason.",
    reasonInvalid: "Use 1 to 200 characters on one line.",
  },
  /** PTS-16 Gift cookies dialog. */
  gift: {
    button: "Gift cookies",
    buttonLabel: (name: string) => `Gift cookies to ${name}`,
    title: "Gift cookies",
    balanceLoading: "Loading your balance…",
    balance: (n: number) => `Your balance: ${cookies(n)}.`,
    noBalance: "You have no cookies to give yet.",
    amountLabel: "Cookies to give",
    amountHint: "A whole number, up to your balance.",
    messageLabel: "Message (optional)",
    messageHint: (name: string) => `Up to 200 characters on one line. ${name} sees this message.`,
    counter: (n: number, max: number) => `${n}/${max}`,
    review: "Review",
    confirm: (n: number, name: string) => `Give ${cookies(n)} to ${name}?`,
    give: (n: number) => `Give ${cookies(n)}`,
    giving: "Giving…",
    back: "Back",
    retry: "Try again",
    close: "Close",
    sent: (n: number, name: string) => `You gave ${cookies(n)} to ${name}.`,
    refusals: {
      amountInvalid: "Enter a whole number of cookies, 1 or more.",
      overBalance: (n: number) => `You have only ${cookies(n)}.`,
      notEnough: "You do not have enough cookies. Your balance was refreshed.",
      self: "You cannot give cookies to yourself.",
      gone: (name: string) => `${name} cannot receive cookies right now.`,
      noMember: "Your account has no member profile in this organization.",
      messageInvalid: "A message can be up to 200 characters on one line.",
    },
  },
  bulk: {
    region: "Give cookies to members",
    selected: (n: number) => `${cookieNumber(n)} selected`,
    hiddenByFilter: (n: number) => `${cookieNumber(n)} not in the current list`,
    giveSelected: (n: number) => `Give cookies (${cookieNumber(n)})`,
    giveAll: (n: number) => `Give cookies to all active members (${cookieNumber(n)})`,
    selectOne: (name: string) => `Select ${name}`,
    selectLoaded: "Select all loaded active members",
    selfReason: "You can't give cookies to yourself.",
    capHint: "You can select at most 1,000 members at a time.",
    titleSelected: "Give cookies to selected members",
    titleAll: "Give cookies to all active members",
    allNote:
      "This gives cookies to every active member of the organization, not only the members in the current list.",
    confirm: (amount: number, count: number) =>
      `Give ${cookies(amount)} to ${members(count)}, ${cookies(amount * count)} in total.`,
    confirmAll: (amount: number, count: number) =>
      `Give ${cookies(amount)} to all ${cookieNumber(count)} active ${count === 1 ? "member" : "members"}, ${cookies(amount * count)} in total.`,
    countLoading: "Counting members…",
    submit: "Give cookies",
    submitting: "Giving…",
    resultGranted: (count: number, amount: number) =>
      `Gave ${cookies(amount)} to ${members(count)}.`,
    skippedHeading: (n: number) => `Skipped ${members(n)}`,
    more: (n: number) => `and ${cookieNumber(n)} more`,
    close: "Close",
    notice: (count: number, amount: number) => `Gave ${cookies(amount)} to ${members(count)}.`,
    reasons: {
      self_grant: "You can't give cookies to yourself.",
      inactive: "Not an active member.",
      not_found: "Member not found.",
      not_allowed: "Already given in another request.",
    } satisfies Record<BulkGrantSkipCode, string>,
    reasonFallback: "Could not give cookies.",
    unknownMember: "A member not in the list",
    empty: "Select at least one member.",
    tooMany: "Select at most 1,000 members.",
  },
  memberView: {
    button: "Cookies",
    buttonLabel: (name: string) => `View cookies for ${name}`,
    adminTitle: (name: string) => `Cookies for ${name}`,
    managerTitle: (name: string) => `Cookies you gave ${name}`,
    managerLead: "Only the cookies you granted to this member are shown.",
    managerEmpty: "You have not granted this member any cookies.",
    historyHeading: "Cookie history",
    deactivated: "Deactivated",
    close: "Close",
    loading: "Loading cookies…",
    reversedNotice: "Entry reversed.",
    /** D253. The board keeps its own title (D226). */
    earnersHidden: `Leave out of ${rankingCopy.boards.earners.title}`,
    earnersHiddenHint:
      "The member is not listed on this ranking board, weekly or event. They are not notified, and their cookies do not change.",
  },
  reverse: {
    heading: "Reverse entry",
    confirm: (name: string, amount: number) =>
      `Reverse this entry? ${name} will lose ${cookies(amount)} (the whole entry). This cannot be undone.`,
    belowZero: "Their spend balance can go below zero.",
    reasonLabel: "Reason",
    reasonHint: "Up to 200 characters. Kept in the history.",
    submit: "Reverse entry",
    submitting: "Reversing…",
    back: "Back",
  },
  refusals: {
    perGrant: (cap: number) => `A single grant can be at most ${cookies(cap)}.`,
    weekly: (remaining: number | null) =>
      remaining === null
        ? "Over your weekly budget."
        : `Over your weekly budget. ${cookies(remaining)} left this week.`,
    alreadyReversed: "This entry was already reversed. The list was reloaded.",
    notReversible: "This entry cannot be reversed. The list was reloaded.",
    gone: "This entry was not found. The list was reloaded.",
  },
};
