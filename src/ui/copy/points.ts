export const pointsCopy = {
  title: "Points",
  lead: "Turn points on for your organization and set the point values and limits.",
  noAccess: "Only admins can change Points settings.",
  loading: "Loading Points settings…",
  retry: "Try again",
  save: "Save",
  saving: "Saving…",
  saved: "Points settings saved.",
  sections: {
    master: "Points",
    rules: "Automatic points",
    cutoff: "Early check-in cutoff",
    kudos: "Kudos",
    limits: "Manager and Admin limits",
  },
  master: {
    label: "Turn points on for this organization",
    hint: "When off, every points control is hidden for every member and nothing is earned or spent. All data is kept.",
  },
  rules: {
    pointsLabel: "Points",
    checkinEarly: {
      label: "Early check-in",
      hint: "Awarded for the first check-in of the day before the cutoff time.",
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
    hint: "Members whose first check-in of the day is before this time (UTC+7) earn the early check-in points. Times are in 15-minute steps.",
  },
  kudosNote: "Saved now. Kudos are not available yet.",
  kudos: {
    points: { label: "Points per kudos", hint: "Points a member receives for one kudos." },
    weeklyBudget: {
      label: "Kudos per member per week",
      hint: "How many kudos a member can give each week. 0 to 50.",
    },
    pairLimit: {
      label: "Kudos limit per pair",
      hint: "Most kudos two members can exchange per calendar month (UTC+7), both directions together. 1 to 10.",
    },
  },
  limits: {
    managerGrantCap: {
      label: "Manager limit per grant",
      hint: "Most points a Manager can grant at once. Not above the Admin limit or the monthly budget.",
    },
    managerMonthlyBudget: {
      label: "Manager monthly budget",
      hint: "Most points a Manager can grant per month. 0 means Managers cannot grant.",
    },
    adminGrantCap: {
      label: "Admin limit per grant",
      hint: "Most points an Admin can grant at once.",
    },
  },
  errors: {
    whole: (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`,
    managerOverAdmin: "The Manager limit cannot be above the Admin limit.",
    managerOverBudget: "The Manager limit cannot be above the Manager monthly budget.",
  },
};
