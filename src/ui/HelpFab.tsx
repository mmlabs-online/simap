"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { reportCopy } from "./copy/report";
import { shellCopy } from "./copy/shell";
import { Icon } from "./Icon";

const ITEM =
  "state-layer flex min-h-control w-full items-center gap-3 rounded-lg px-3 text-left text-label text-text-primary no-underline cursor-pointer " +
  "enabled:hover:bg-canvas hover:bg-canvas aria-[current=page]:font-semibold disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Floating help button, bottom right on every signed-in page: opens a small panel with "Report a problem", the
 * Credits link and the release version. Below md it sits above the bottom bar, and above the floating check-in button
 * on the check-in view. Disclosure pattern: Esc, an outside click or navigation closes it.
 */
export function HelpFab({
  version,
  pathname,
  onReport,
  initialOpen = false,
}: {
  version: string;
  pathname: string;
  /** Opens the "Report a problem" dialog (SYS-05); the entry is disabled without it. */
  onReport?: () => void;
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

  const label = open ? shellCopy.help.close : shellCopy.help.open;
  return (
    <div
      ref={root}
      data-slot="help-fab"
      className="fixed right-4 z-30 flex flex-col items-end gap-2 bottom-[calc(--spacing(20)+env(safe-area-inset-bottom))] max-md:[body:has([data-slot=checkin-button])_&]:bottom-[calc(--spacing(36)+env(safe-area-inset-bottom))] md:right-6 md:bottom-6"
    >
      {open && (
        <div
          id={panelId}
          className="flex w-64 flex-col gap-1 rounded-xl border border-border bg-surface p-2 shadow-dialog"
        >
          <button
            type="button"
            className={ITEM}
            disabled={!onReport}
            onClick={() => {
              setOpen(false);
              onReport?.();
            }}
          >
            <Icon name="bug_report" size={20} className="text-text-secondary" />
            {reportCopy.open}
          </button>
          <Link
            href="/credits"
            aria-current={pathname === "/credits" ? "page" : undefined}
            className={ITEM}
            onClick={() => setOpen(false)}
          >
            <Icon name="copyright" size={20} className="text-text-secondary" />
            {shellCopy.help.credits}
          </Link>
          <p className="mt-1 flex items-center gap-3 border-t border-divider px-3 pt-3 pb-1 text-caption text-text-secondary">
            <Icon name="info" size={20} />
            {shellCopy.help.version(version)}
          </p>
        </div>
      )}
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="state-layer inline-flex size-11 flex-none cursor-pointer items-center justify-center rounded-full bg-text-primary text-surface shadow-dialog transition-transform duration-(--duration-ui) ease-out active:scale-95"
      >
        <Icon name={open ? "close" : "question_mark"} size={22} />
      </button>
    </div>
  );
}
