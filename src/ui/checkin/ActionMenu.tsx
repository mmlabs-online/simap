"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export type ActionMenuItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  /** The chosen item: marked with `aria-checked` (menuitemradio). */
  current?: boolean;
  onSelect: () => void;
};

/** The next focused index for a key in an open menu, or null when the key is not a navigation key. */
export function nextIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** What a key does on the closed trigger (opens, focusing the first or last item) or in the open menu. */
export function keyAction(key: string, open: boolean): "open-first" | "open-last" | "close" | null {
  if (!open) {
    if (key === "ArrowDown") return "open-first";
    if (key === "ArrowUp") return "open-last";
    return null;
  }
  return key === "Escape" || key === "Tab" ? "close" : null;
}

/**
 * A menu button (WAI-ARIA menu-button pattern): the trigger toggles a `role="menu"` list; arrows, Home/End move
 * focus, Enter/Space choose, Escape closes and refocuses the trigger, an outside press or Tab closes.
 */
export function ActionMenu({
  label,
  trigger,
  items,
  disabled = false,
}: {
  label: string;
  trigger: ReactNode;
  items: ActionMenuItem[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [focusAt, setFocusAt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  const openAt = (i: number) => {
    setFocusAt(i);
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (open) refs.current[focusAt]?.focus();
  }, [open, focusAt]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const act = keyAction(e.key, open);
    if (act === "open-first" || act === "open-last") {
      e.preventDefault();
      openAt(act === "open-first" ? 0 : items.length - 1);
    } else if (act === "close") {
      if (e.key === "Escape") e.preventDefault();
      close(e.key === "Escape");
    } else if (open) {
      const at = refs.current.findIndex((b) => b === document.activeElement);
      const n = nextIndex(e.key, at, items.length);
      if (n !== null) {
        e.preventDefault();
        setFocusAt(n);
        refs.current[n]?.focus();
      }
    }
  };

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() =>
          open
            ? close(false)
            : openAt(
                Math.max(
                  0,
                  items.findIndex((i) => i.current),
                ),
              )
        }
        className="flex min-h-control items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-label font-semibold text-text-primary enabled:cursor-pointer enabled:hover:border-border-strong disabled:cursor-wait disabled:opacity-50"
      >
        {trigger}
        <span aria-hidden="true" className="text-caption">
          ▾
        </span>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute left-0 top-full z-20 mt-1 flex w-max min-w-full max-w-[90vw] flex-col rounded-lg border border-border bg-surface p-1 shadow-dialog"
        >
          {items.map((item, i) => (
            <button
              key={item.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-current={item.current ? "true" : undefined}
              onClick={() => {
                close(true);
                item.onSelect();
              }}
              className={`flex min-h-control cursor-pointer items-center gap-2 rounded-md px-3 text-left text-label text-text-primary hover:bg-tile focus-visible:bg-tile ${item.current ? "font-semibold" : ""}`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
