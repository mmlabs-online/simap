import { EVENT_RANKING_START } from "@/lib/points/ranking";
import { addDaysIso } from "@/lib/points/week";
import { cookieNumber, cookies } from "./cookies";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** `Mon Dec 14` from `YYYY-MM-DD`, by parts (no locale calls). */
const dayLabel = (date: string) => {
  const [, m, d] = date.split("-");
  const dow = DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${dow} ${MONTHS[Number(m) - 1] ?? m} ${Number(d)}`;
};

const eventStart = dayLabel(EVENT_RANKING_START.slice(0, 10));
const eventSince = `since ${eventStart}, 00:00 (UTC+7)`;

/**
 * English copy of the cookie boards (PTS-08, D226, D36). The three board titles keep Ming's Vietnamese names (D226
 * exception to D36); each has an English subtitle.
 */
export const rankingCopy = {
  title: "Cookie ranking",
  zone: "(UTC+7)",
  boards: {
    richest: {
      title: "Top đại gia",
      subtitle: "Richest: most cookies right now",
      listLabel: "Richest members by cookies now",
      empty: "No one has cookies yet.",
    },
    earners: {
      title: "Top Hoa Hậu",
      subtitle: "Top earners: most cookies received from colleagues this week",
      listLabel: "Top earners this week",
      empty: "No one has received cookies from colleagues this week yet.",
    },
    spenders: {
      title: "Kẻ hủy diệt cookie",
      subtitle: "Top spenders: most cookies spent this week, refunds deducted",
      listLabel: "Top spenders this week",
      empty: "No one has spent cookies this week yet.",
    },
    eventRichest: {
      title: "Top đại gia",
      subtitle: `Event: most cookies earned ${eventSince}, spending not deducted`,
      listLabel: "Members who earned the most cookies in the event",
      empty: `No one has earned cookies since ${eventStart} yet.`,
    },
    eventEarners: {
      title: "Top Hoa Hậu",
      subtitle: `Event: most cookies received from colleagues ${eventSince}`,
      listLabel: "Members who received the most cookies in the event",
      empty: `No one has received cookies from colleagues since ${eventStart} yet.`,
    },
  },
  you: "(You)",
  yourRank: (rank: number, n: number) => `Your rank: ${rank} · ${cookies(n)}`,
  notRanked: "Not ranked yet",
  points: (n: number) => cookies(n),
  /** Podium and rows show the number beside the cookie icon; the full "N cookies" is screen-reader text. */
  podiumPoints: (n: number) => cookieNumber(n),
  rankLabel: (n: number) => `Rank ${n}`,
  /** `st`, `nd`, `rd` or `th` after a rank number on the podium (11th, 12th, 13th). */
  ordinalSuffix: (n: number) => {
    const t = n % 100;
    if (t >= 11 && t <= 13) return "th";
    return ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  },
  loading: "Loading ranking…",
  retry: "Try again",
  off: {
    title: "Cookies are turned off",
    body: "The ranking is available while cookies are turned on for your organization.",
  },
  /** `Mon Dec 14 – Sun Dec 20` for the week that starts on `weekStart` (`YYYY-MM-DD`, a Monday). */
  weekLabel: (weekStart: string) =>
    `${dayLabel(weekStart)} – ${dayLabel(addDaysIso(weekStart, 6))}`,
};
