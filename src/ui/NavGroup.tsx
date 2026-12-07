"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { flyoutPosition } from "@/lib/nav-flyout";
import { isActive, isGroupActive, type NavItem } from "@/lib/nav";
import { shellCopy } from "./copy/shell";
import { Icon } from "./Icon";
import { NavLink } from "./NavLink";

const ITEM_BASE =
  "state-layer relative flex items-center min-h-control rounded-lg no-underline text-text-secondary hover:text-text-primary aria-[current=page]:bg-canvas aria-[current=page]:font-semibold aria-[current=page]:text-text-primary";

function Indicator() {
  return (
    <span
      aria-hidden="true"
      data-slot="nav-indicator"
      className="absolute rounded-full bg-workspace-primary left-0 inset-y-2 w-1"
    />
  );
}

/**
 * The Configurations group (SHL-05). Three variants, picked by CSS so the hidden ones are display:none:
 * the bottom-bar link to the cards page, the expanded sidebar disclosure and the icons-only rail flyout.
 */
export function NavGroup({
  item,
  pathname,
  initialFlyoutOpen = false,
}: {
  item: NavItem;
  pathname: string;
  /** Tests only: render the rail flyout open. */
  initialFlyoutOpen?: boolean;
}) {
  const children = item.children ?? [];
  const label = shellCopy.nav[item.id];
  const groupActive = isGroupActive(item, pathname);
  const anyChildActive = children.some((c) => isActive(c, pathname));

  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const flyout = useRef<HTMLDivElement>(null);
  const listId = useId();
  const flyoutId = useId();
  const headingId = useId();

  const [open, setOpen] = useState(groupActive);
  const [flyoutOpen, setFlyoutOpen] = useState(initialFlyoutOpen);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (groupActive) setOpen(true);
  }, [pathname]);
  useEffect(() => setFlyoutOpen(false), [pathname]);

  useLayoutEffect(() => {
    if (!flyoutOpen || !trigger.current || !flyout.current) return;
    setPos(
      flyoutPosition(
        trigger.current.getBoundingClientRect(),
        flyout.current.offsetHeight,
        innerHeight,
      ),
    );
  }, [flyoutOpen]);

  useEffect(() => {
    if (!flyoutOpen) return;
    const close = () => setFlyoutOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      trigger.current?.focus();
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && !root.current?.contains(next)) close();
    };
    const onScroll = (e: Event) => {
      if (!flyout.current?.contains(e.target as Node)) close();
    };
    const node = root.current;
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    node?.addEventListener("focusout", onFocusOut);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      node?.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [flyoutOpen]);

  const headerShowsIndicator = groupActive && !(open && anyChildActive);

  return (
    <div data-slot="nav-group" ref={root} className="flex-1 min-w-16 md:flex-none md:w-full">
      <div data-slot="nav-group-mobile" className="flex md:hidden">
        <NavLink
          item={item}
          label={label}
          active={groupActive}
          current={isActive(item, pathname)}
        />
      </div>

      <div data-slot="nav-group-expanded" className="hidden md:block md:rail:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
          className={`${ITEM_BASE} w-full gap-3 px-3 cursor-pointer ${groupActive ? "font-semibold text-text-primary" : ""}`}
        >
          {headerShowsIndicator && <Indicator />}
          <span className="relative flex size-8 flex-none items-center justify-center">
            <Icon name={item.icon} filled={headerShowsIndicator} size={22} />
          </span>
          <span className="flex-1 text-left text-label whitespace-nowrap">{label}</span>
          <Icon
            name="expand_more"
            size={20}
            className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
        {open && (
          <ul id={listId} className="flex flex-col gap-1 pt-1">
            {children.map((child) => {
              const active = isActive(child, pathname);
              return (
                <li key={child.id}>
                  <Link
                    href={child.href}
                    data-slot="nav-subitem"
                    aria-current={active ? "page" : undefined}
                    className={`${ITEM_BASE} w-full pl-[calc(var(--space-3)+var(--space-8)+var(--space-3))] pr-3 text-label whitespace-nowrap`}
                  >
                    {active && <Indicator />}
                    {shellCopy.nav[child.id]}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div data-slot="nav-group-rail" className="relative hidden md:rail:block">
        <button
          type="button"
          ref={trigger}
          aria-expanded={flyoutOpen}
          aria-controls={flyoutOpen ? flyoutId : undefined}
          onClick={() => setFlyoutOpen((o) => !o)}
          className={`group ${ITEM_BASE} w-full justify-center cursor-pointer ${groupActive ? "font-semibold text-text-primary" : ""}`}
        >
          {groupActive && <Indicator />}
          <span className="relative flex size-8 flex-none items-center justify-center">
            <Icon name={item.icon} filled={groupActive} size={22} />
          </span>
          <span className="sr-only">{label}</span>
          {!flyoutOpen && (
            <span
              aria-hidden="true"
              data-slot="nav-tooltip"
              className="pointer-events-none absolute left-full top-1/2 z-20 ml-2 -translate-y-1/2 whitespace-nowrap rounded-sm border border-border bg-surface px-2 py-1 text-caption text-text-primary opacity-0 shadow-card group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              {label}
            </span>
          )}
        </button>
        {flyoutOpen && (
          <div
            id={flyoutId}
            ref={flyout}
            style={pos ?? { top: 0, left: 0, visibility: "hidden" }}
            className="fixed z-50 min-w-48 max-h-[calc(100dvh_-_var(--space-4))] overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-card"
          >
            <p id={headingId} className="px-3 py-2 text-caption font-semibold text-text-secondary">
              {label}
            </p>
            <ul aria-labelledby={headingId} className="flex flex-col gap-1">
              {children.map((child) => {
                const active = isActive(child, pathname);
                return (
                  <li key={child.id}>
                    <Link
                      href={child.href}
                      data-slot="nav-subitem"
                      aria-current={active ? "page" : undefined}
                      onClick={() => setFlyoutOpen(false)}
                      className={`${ITEM_BASE} w-full gap-3 px-3 text-label whitespace-nowrap`}
                    >
                      {active && <Indicator />}
                      <Icon name={child.icon} filled={active} size={20} />
                      {shellCopy.nav[child.id]}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
