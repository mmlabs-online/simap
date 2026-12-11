import type { ReactNode } from "react";
import Link from "next/link";
import { CookieIcon } from "../CookieIcon";
import { shortcutsCopy } from "../copy/shortcuts";
import { TrophyIcon } from "../TrophyIcon";

export const RANKING_PATH = "/missions/ranking";
export const RULES_PATH = "/missions/rules";

const CARD =
  "flex min-h-16 items-center gap-3 rounded-xl border border-divider bg-surface px-3 py-2 shadow-card transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2";

function Chevron() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      className="ml-auto shrink-0 text-text-secondary"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M6 3l5 5-5 5" />
    </svg>
  );
}

function Tile({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-divider bg-white">
      {children}
    </span>
  );
}

function Text({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-label font-semibold text-text-primary">{title}</span>
      <span className="block text-caption text-text-secondary">{hint}</span>
    </span>
  );
}

/** The Monthly ranking and Cookie rules shortcut cards, shared by the Points tab and the Missions page (PTS-08, PTS-13). */
export function CookieShortcutCards() {
  return (
    <nav aria-label={shortcutsCopy.label} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Link href={RANKING_PATH} className={CARD}>
        <Tile>
          <TrophyIcon size={2} />
        </Tile>
        <Text {...shortcutsCopy.ranking} />
        <Chevron />
      </Link>
      <Link href={RULES_PATH} className={CARD}>
        <Tile>
          <CookieIcon size={2} />
        </Tile>
        <Text {...shortcutsCopy.rules} />
        <Chevron />
      </Link>
    </nav>
  );
}
