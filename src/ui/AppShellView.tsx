import Link from "next/link";
import type { ReactNode } from "react";
import { isActive, navSectionsFor, type NavId } from "@/lib/nav";
import type { Session } from "@/lib/session";
import { AvatarMenu } from "./AvatarMenu";
import { Button, IconButton } from "./Button";
import { APP_VERSION } from "./app-version";
import { Card } from "./Card";
import { CookieIcon } from "./CookieIcon";
import { shellCopy } from "./copy/shell";
import { HelpFab } from "./HelpFab";
import { Icon } from "./Icon";
import { MaintenanceNotice } from "./MaintenanceNotice";
import { NavGroup } from "./NavGroup";
import { NavLink } from "./NavLink";
import { formatPoints } from "./points/history-format";
import { badgeText } from "./requests/request-badge";
import type { ShellActions } from "./session";
import { SidebarToggle } from "./SidebarToggle";
import { ThemeToggle } from "./ThemeToggle";

// App z scale (root stacking context): map (isolated) < header 5 < mobile nav 10 / sticky 10-20 / check-in slot 20
// < snow 25 (SNOW_Z, src/lib/snow.ts) < HelpFab and chat pickers 30 < header with notification panel 35
// < RoomSwitcher 40 < nav rail 45 (tooltips 20, flyout 50 inside) < dev banner 50 < skip link 70 < native dialogs
// (top layer). A future toast must sit above 25. snow-z.test.ts guards the order.
/** The labelled organization chip: a switch button when the user can switch, else a static chip (SIM-225). */
function OrgChip({ name, onSwitch }: { name: string; onSwitch?: () => void }) {
  const body = (
    <>
      <span className="sr-only sm:not-sr-only text-caption uppercase tracking-wide text-text-secondary">
        {shellCopy.orgChip.caption}
      </span>
      <span className="min-w-0 max-w-[40vw] truncate text-label font-semibold text-text-primary">
        {name}
      </span>
    </>
  );
  const cls =
    "flex min-h-control min-w-0 flex-col justify-center rounded-lg border border-border bg-canvas px-3 text-left";
  if (!onSwitch)
    return (
      <div data-slot="org-chip" className={cls}>
        {body}
      </div>
    );
  return (
    <button
      type="button"
      data-slot="org-chip"
      aria-label={shellCopy.orgChip.switchLabel(name)}
      onClick={onSwitch}
      className={`${cls} state-layer cursor-pointer hover:border-border-strong`}
    >
      {body}
    </button>
  );
}

/**
 * Presentational app shell: sidebar (>= 800 px) or bottom bar, header and main.
 * Takes the session as a prop so it renders without a router or context.
 * Nav entries are hidden by tier for UX only; the API enforces permissions.
 */
export function AppShellView({
  session,
  pathname,
  actions,
  pointsOn = false,
  badges,
  badgeLabels,
  version = APP_VERSION,
  photoUrl,
  onReport,
  bell,
  onWhatsNew,
  cookieBalance,
  children,
}: {
  session: Session | null;
  pathname: string;
  actions: ShellActions;
  /** Points are on for the org (PTS-06): shows the Missions entry. Hiding is UX only. */
  pointsOn?: boolean;
  /** A count per nav entry (0 or missing: no badge). Only entries the tier can see render. */
  badges?: Partial<Record<NavId, number>>;
  /** Screen-reader text per nav entry; it replaces the default text for the entry's count. */
  badgeLabels?: Partial<Record<NavId, string>>;
  /** The release tag shown in the help menu (SIM-040); defaults to the build-time constant. */
  version?: string;
  /** The member's own photo (blob URL); initials when null. */
  photoUrl?: string | null;
  /** Opens the "Report a problem" dialog (SIM-079.1); the help-menu entry is disabled without it. */
  onReport?: () => void;
  /** The notifications bell (SIM-093.2); rendered signed in, between the theme toggle and the refresh button. */
  bell?: ReactNode;
  /** Opens the current announcement in a dialog (help-menu "What's new" entry). */
  onWhatsNew?: () => void;
  /** The member's own spend balance in this org (BUG-024); null or missing (points off, unknown): not shown. */
  cookieBalance?: number | null;
  children: ReactNode;
}) {
  const sections = session ? navSectionsFor(session.tier, { pointsOn }) : [];

  return (
    <div className="flex flex-col-reverse md:flex-row h-dvh w-full overflow-hidden text-text-primary">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:inline-flex focus:min-h-control focus:items-center focus:rounded-lg focus:bg-workspace-action focus:px-4 focus:text-label focus:text-on-action"
      >
        {shellCopy.skipLink}
      </a>

      {session && (
        <nav
          aria-label={shellCopy.navLabel}
          className="flex-none flex md:flex-col md:w-sidebar md:rail:w-sidebar-rail md:gap-2 md:px-3 md:rail:px-2 md:pt-4 md:pb-4 md:overflow-y-auto md:rail:overflow-visible md:rail:short:overflow-y-auto
                     pb-[env(safe-area-inset-bottom)] bg-surface border-t md:border-t-0 md:border-r border-divider z-10 md:z-[45]"
        >
          <div className="hidden md:flex items-center gap-2 px-3 pb-2 md:rail:justify-center md:rail:px-0">
            <img
              src="/brand/simap-logo.svg"
              alt={shellCopy.brand}
              className="h-10 w-auto md:rail:hidden"
            />
            <img
              src="/brand/simap-icon.svg"
              alt={shellCopy.brand}
              className="hidden size-10 md:rail:block"
            />
          </div>
          <div className="flex md:flex-col gap-1 w-full overflow-x-auto md:overflow-visible">
            {sections.map((section) => (
              <div
                key={section.id}
                role="group"
                aria-labelledby={`nav-section-${section.id}`}
                className="contents md:flex md:flex-col md:gap-1 md:rail:not-first:border-t md:rail:not-first:border-divider md:rail:not-first:pt-1"
              >
                <p
                  id={`nav-section-${section.id}`}
                  className="hidden md:block md:rail:sr-only px-3 pt-2 text-caption font-semibold uppercase tracking-wide text-text-secondary"
                >
                  {shellCopy.navSections[section.id]}
                </p>
                {section.items.map((item) => {
                  if (item.children)
                    return <NavGroup key={item.id} item={item} pathname={pathname} />;
                  const count = badges?.[item.id] ?? 0;
                  const text = badgeText(count);
                  return (
                    <NavLink
                      key={item.id}
                      item={item}
                      label={shellCopy.nav[item.id]}
                      active={isActive(item, pathname)}
                      badge={
                        text === null
                          ? null
                          : {
                              text,
                              srLabel:
                                badgeLabels?.[item.id] ??
                                (shellCopy.badge.byNav[item.id] ?? shellCopy.badge.newDecisions)(
                                  count,
                                ),
                            }
                      }
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="hidden md:flex md:mt-auto px-1 pt-2 md:rail:justify-center md:rail:px-0">
            <SidebarToggle />
          </div>
        </nav>
      )}

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-16 flex-none flex items-center gap-1 sm:gap-2 px-4 md:px-6 bg-surface border-b border-divider z-[5] has-[[data-slot=notification-panel]]:z-[35] has-[[data-slot=avatar-menu-panel]]:z-[35]">
          <div className="flex min-w-0 items-center gap-2 overflow-hidden">
            <img
              src="/brand/simap-logo.svg"
              alt={shellCopy.brand}
              className={`h-8 w-auto flex-none${session ? " md:hidden" : ""}`}
            />
          </div>
          {session && (
            <>
              {session.devToken && (
                <span
                  title={session.devToken.tooltip}
                  className={`inline-flex flex-none items-center whitespace-nowrap rounded-sm border px-2 text-caption font-semibold uppercase tracking-wide ${
                    session.devToken.prod
                      ? "border-danger bg-danger-tint text-danger"
                      : "border-warning bg-warning-tint text-warning"
                  }`}
                >
                  {session.devToken.label}
                </span>
              )}
              {session.orgName && <OrgChip name={session.orgName} onSwitch={actions.switchOrg} />}
            </>
          )}

          <div className="flex-1" />

          {session && cookieBalance != null && (
            <Link
              href="/portal?tab=points"
              aria-label={shellCopy.cookieBalance.label(formatPoints(cookieBalance))}
              className="inline-flex min-h-control flex-none items-center gap-1 whitespace-nowrap rounded-lg px-2 text-label tabular-nums text-text-primary hover:bg-canvas"
            >
              <CookieIcon className="shrink-0" />
              <span>{formatPoints(cookieBalance)}</span>
            </Link>
          )}

          <ThemeToggle />

          {session && (
            <>
              {bell}
              <AvatarMenu
                name={session.displayName?.trim() || session.email.split("@")[0]}
                email={session.email}
                tier={session.tier}
                photoUrl={photoUrl}
                devToken={!!session.devToken}
                actions={actions}
                pathname={pathname}
              />
            </>
          )}
        </header>

        {session?.tier === "admin" && session.maintenance && <MaintenanceNotice />}

        <main
          id="main"
          tabIndex={-1}
          className="flex flex-1 flex-col min-h-0 overflow-auto relative outline-none"
        >
          {session ? (
            children
          ) : (
            <div className="page-content">
              <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <Icon name="login" size={36} className="text-text-secondary" />
                <h1 className="text-display font-semibold text-text-primary">
                  {shellCopy.signedOut.title}
                </h1>
                <p className="text-label text-text-secondary">{shellCopy.signedOut.body}</p>
                <Button disabled>{shellCopy.signedOut.signIn}</Button>
              </Card>
            </div>
          )}
        </main>
      </div>
      {session && (
        <HelpFab
          version={version}
          pathname={pathname}
          onReport={onReport}
          onWhatsNew={onWhatsNew}
        />
      )}
    </div>
  );
}
