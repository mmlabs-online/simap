import Link from "next/link";
import type { NavItem } from "@/lib/nav";
import { shellCopy } from "./copy/shell";
import { Icon } from "./Icon";

/**
 * One nav entry (sidebar row, rail icon or bottom-bar tab). `active` draws the indicator and the filled icon;
 * `current` sets aria-current. They differ only for a group's mobile link, which is "active" on any sub-page.
 */
export function NavLink({
  item,
  label,
  active,
  current = active,
  badge,
  className = "",
}: {
  item: NavItem;
  label: string;
  active: boolean;
  current?: boolean;
  badge?: { text: string; srLabel: string } | null;
  className?: string;
}) {
  const containsCurrent = active && !current ? " bg-canvas font-semibold text-text-primary" : "";
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={`group state-layer relative flex flex-col md:flex-row items-center gap-1 md:gap-3 flex-1 md:flex-none
                             min-w-16 md:w-full min-h-16 md:min-h-control px-1 py-2 md:px-3 md:rail:px-0 md:rail:justify-center md:py-0 rounded-lg no-underline
                             text-text-secondary hover:text-text-primary aria-[current=page]:bg-canvas
                             aria-[current=page]:font-semibold aria-[current=page]:text-text-primary
                             transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out${containsCurrent}${className ? ` ${className}` : ""}`}
    >
      {active && (
        <span
          aria-hidden="true"
          data-slot="nav-indicator"
          className="absolute rounded-full bg-workspace-primary inset-x-3 top-0 h-1 md:inset-x-auto md:left-0 md:inset-y-2 md:h-auto md:w-1"
        />
      )}
      <span className="relative flex size-8 flex-none items-center justify-center">
        <Icon name={item.icon} filled={active} size={22} />
        {badge && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-2 min-w-5 h-5 px-1 rounded-full border border-surface bg-danger-tint text-danger text-caption leading-4 font-semibold text-center"
          >
            {badge.text}
          </span>
        )}
      </span>
      <span className="text-caption md:text-label whitespace-nowrap md:rail:sr-only">{label}</span>
      <span
        aria-hidden="true"
        data-slot="nav-tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-20 ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-sm border border-border bg-surface px-2 py-1 text-caption text-text-primary opacity-0 shadow-card md:rail:block group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
      {badge && <span className="sr-only">{badge.srLabel}</span>}
    </Link>
  );
}
