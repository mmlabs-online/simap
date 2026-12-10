import { cookies, cookieWord } from "./cookies";

/** Send a cookie (code name kudos) copy: the dialog, the entry buttons and the sender's list (PTS-07, D36). */
export const kudosCopy = {
  button: "Send a cookie",
  buttonLabel: (name: string) => `Send a cookie to ${name}`,
  title: "Send a cookie",
  reasonLabel: "Reason",
  reasonHint: (name: string) => `Up to 200 characters on one line. ${name} sees this reason.`,
  counter: (n: number, max: number) => `${n}/${max}`,
  submit: "Send a cookie",
  submitting: "Sending…",
  budgetLoading: "Loading your sends left…",
  budget: (left: number, of: number) => `Sends left this week: ${left} of ${of}.`,
  earns: (name: string, n: number) => `${name} gets ${cookies(n)}.`,
  resets: "Resets on Monday (UTC+7).",
  noBudget: "You have no sends left this week.",
  sent: (name: string) => `Cookie sent to ${name}.`,
  close: "Close",
  refusals: {
    budget: "You have no sends left this week.",
    self: "You cannot send a cookie to yourself.",
    pair: (name: string, cap: number | null) =>
      cap === null
        ? `You and ${name} have reached this month's send limit.`
        : `You and ${name} have reached this month's limit of ${cap} ${cap === 1 ? "send" : "sends"}.`,
    gone: (name: string) => `${name} cannot receive cookies right now.`,
    noMember: "Your account has no member profile in this organization.",
    reasonRequired: "Enter a reason.",
    reasonInvalid: "Use 1 to 200 characters on one line.",
  },
  sentList: {
    title: "Cookies you sent",
    zone: "(UTC+7)",
    to: (name: string) => `To ${name}`,
    toFormer: "To a former member",
    empty: "You have not sent any cookies yet.",
    loadMore: "Load more",
    loadingMore: "Loading…",
    retry: "Try again",
    showing: (n: number) => `Showing ${n} ${cookieWord(n)} you sent.`,
  },
};
