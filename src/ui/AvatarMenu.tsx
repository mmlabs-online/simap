"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { Session } from "@/lib/session";
import { Avatar } from "./Avatar";
import { shellCopy } from "./copy/shell";
import { Icon } from "./Icon";
import { portalTabHref } from "./portal/portal-state";
import { RoleBadge } from "./RoleBadge";
import type { ShellActions } from "./session";

const ITEM =
  "state-layer flex min-h-control w-full items-center gap-2 rounded-lg px-3 text-left text-label text-text-primary no-underline cursor-pointer enabled:hover:bg-canvas disabled:cursor-not-allowed disabled:text-disabled-fg";

/**
 * Avatar button in the header with a disclosure panel: Profile, Refresh permissions and Sign out (SIM-225).
 * Esc returns focus to the trigger; an outside click, focus leaving, navigation or an item click closes it.
 */
export function AvatarMenu({
  name,
  email,
  tier,
  photoUrl,
  devToken,
  actions,
  pathname,
  initialOpen = false,
}: {
  name: string;
  email: string;
  tier: Session["tier"];
  photoUrl?: string | null;
  /** Dev-token sessions have no sign-out. */
  devToken?: boolean;
  actions: Pick<ShellActions, "refreshPermissions" | "signOut">;
  pathname: string;
  /** Tests only: render with the panel open. */
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      data-slot="avatar-menu"
      className="relative flex-none"
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={open ? shellCopy.accountMenu.close : shellCopy.accountMenu.open}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={email}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-control min-w-control items-center gap-2 rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action"
      >
        <Avatar name={name} size={40} src={photoUrl} />
        <span className="hidden lg:inline-flex">
          <RoleBadge tier={tier} />
        </span>
        <Icon name="expand_more" size={20} className="text-text-secondary" />
      </button>
      {open && (
        <div
          id={panelId}
          data-slot="avatar-menu-panel"
          className="absolute right-0 top-full z-10 mt-2 flex w-64 flex-col gap-1 rounded-lg border border-border bg-surface p-2 shadow-card"
        >
          <p className="px-3 py-1">
            <span className="block truncate text-label font-semibold text-text-primary">
              {name}
            </span>
            <span className="block truncate text-caption text-text-secondary">{email}</span>
          </p>
          <Link
            href={portalTabHref("/portal", "profile")}
            data-header-profile
            className={ITEM}
            onClick={() => setOpen(false)}
          >
            <Icon name="person" size={20} />
            {shellCopy.accountMenu.profile}
          </Link>
          <button
            type="button"
            className={ITEM}
            disabled={!actions.refreshPermissions}
            onClick={() => {
              setOpen(false);
              actions.refreshPermissions?.();
            }}
          >
            <Icon name="sync" size={20} />
            {shellCopy.actions.refreshPermissions}
          </button>
          {!devToken && (
            <button
              type="button"
              className={ITEM}
              disabled={!actions.signOut}
              onClick={() => {
                setOpen(false);
                actions.signOut?.();
              }}
            >
              <Icon name="logout" size={20} />
              {shellCopy.actions.signOut}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
