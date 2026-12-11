import Link from "next/link";
import { rankingCopy } from "../copy/ranking";

export const RANKING_PATH = "/missions/ranking";
export const RULES_PATH = "/missions/rules";

/** The entry link to the monthly ranking, shared by the Points tab and the Missions page (PTS-08). */
export function RankingLink() {
  return (
    <Link
      href={RANKING_PATH}
      className="inline-flex min-h-control items-center self-start text-label font-semibold text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {rankingCopy.link}
    </Link>
  );
}
