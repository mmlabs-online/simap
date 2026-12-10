/** Thanks (kudos) copy: the dialog, the entry buttons and the sender's list (PTS-07, D36). */
export const kudosCopy = {
  button: "Thank",
  buttonLabel: (name: string) => `Thank ${name}`,
  title: "Send thanks",
  reasonLabel: "Reason",
  reasonHint: (name: string) => `Up to 200 characters on one line. ${name} sees this reason.`,
  counter: (n: number, max: number) => `${n}/${max}`,
  submit: "Send thanks",
  submitting: "Sending…",
  budgetLoading: "Loading your thanks left…",
  budget: (left: number, of: number) => `Thanks left this week: ${left} of ${of}.`,
  earns: (name: string, points: number) =>
    `${name} gets ${points} ${points === 1 ? "point" : "points"}.`,
  resets: "Resets on Monday (UTC+7).",
  noBudget: "You have no thanks left this week.",
  sent: (name: string) => `Thanks sent to ${name}.`,
  close: "Close",
  refusals: {
    budget: "You have no thanks left this week.",
    self: "You cannot thank yourself.",
    pair: (name: string, cap: number | null) =>
      cap === null
        ? `You and ${name} have reached this month's thanks limit.`
        : `You and ${name} have reached this month's limit of ${cap} thanks.`,
    gone: (name: string) => `${name} cannot receive thanks right now.`,
    noMember: "Your account has no member profile in this organization.",
    reasonRequired: "Enter a reason.",
    reasonInvalid: "Use 1 to 200 characters on one line.",
  },
  sentList: {
    title: "Thanks you sent",
    zone: "(UTC+7)",
    to: (name: string) => `To ${name}`,
    toFormer: "To a former member",
    empty: "You have not sent any thanks yet.",
    loadMore: "Load more",
    loadingMore: "Loading…",
    retry: "Try again",
    showing: (n: number) => `Showing ${n} thanks you sent.`,
  },
};
