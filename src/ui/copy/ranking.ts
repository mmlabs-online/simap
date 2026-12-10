import { cookies } from "./cookies";

/** English copy of the monthly ranking (PTS-08, OQ-151, D36). */
export const rankingCopy = {
  title: "Monthly ranking",
  link: "Monthly ranking",
  zone: "(UTC+7)",
  toggleLabel: "Month",
  current: "This month",
  previous: "Last month",
  listLabel: "Top members by cookies earned",
  you: "(You)",
  yourRank: (rank: number, n: number) => `Your rank: ${rank} · ${cookies(n)}`,
  notRanked: "Not ranked yet",
  points: (n: number) => cookies(n),
  rankLabel: (n: number) => `Rank ${n}`,
  empty: "No one has earned cookies this month yet.",
  emptyPrevious: "No one earned cookies last month.",
  loading: "Loading ranking…",
  retry: "Try again",
  off: {
    title: "Cookies are turned off",
    body: "The ranking is available while cookies are turned on for your organization.",
  },
  monthLabel: (yyyyMm: string) => {
    const [y, m] = yyyyMm.split("-");
    const names = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    return `${names[Number(m) - 1] ?? m} ${y}`;
  },
};
