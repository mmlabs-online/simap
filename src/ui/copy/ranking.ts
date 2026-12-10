/** English copy of the monthly ranking (PTS-08, OQ-151, D36). */
export const rankingCopy = {
  title: "Monthly ranking",
  link: "Monthly ranking",
  zone: "(UTC+7)",
  toggleLabel: "Month",
  current: "This month",
  previous: "Last month",
  listLabel: "Top members by points earned",
  you: "(You)",
  yourRank: (rank: number, points: number) =>
    `Your rank: ${rank} · ${points} ${points === 1 ? "point" : "points"}`,
  notRanked: "Not ranked yet",
  points: (n: number) => `${n} ${n === 1 ? "point" : "points"}`,
  rankLabel: (n: number) => `Rank ${n}`,
  empty: "No one has earned points this month yet.",
  emptyPrevious: "No one earned points last month.",
  loading: "Loading ranking…",
  retry: "Try again",
  off: {
    title: "Points are turned off",
    body: "The ranking is available while points are turned on for your organization.",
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
