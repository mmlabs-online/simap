"use client";

import { useEffect, useId, useRef, type FocusEvent } from "react";
import { NotificationBellView } from "./NotificationBellView";
import { useNotifications } from "./NotificationsProvider";

/**
 * The shell's bell: reads the notifications context and adds the disclosure behaviour of the help menu. Esc, an
 * outside click, focus leaving the bell or a route change closes the panel. Opening moves focus to its heading.
 */
export function NotificationBell({ pathname }: { pathname: string }) {
  const n = useNotifications();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const headingId = useId();
  const open = n?.open ?? false;
  const setOpen = n?.setOpen;

  useEffect(() => setOpen?.(false), [pathname, setOpen]);

  useEffect(() => {
    if (!open || !setOpen) return;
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
  }, [open, setOpen]);

  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);

  if (!n) return null;

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (open && e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) {
      n.setOpen(false);
    }
  };

  return (
    <div onBlur={onBlur} className="flex-none">
      <NotificationBellView
        unread={n.unread}
        open={n.open}
        items={n.items}
        newIds={n.newIds}
        now={n.now}
        nextCursor={n.nextCursor}
        status={n.status}
        error={n.error}
        announcement={n.announcement}
        panelId={panelId}
        headingId={headingId}
        rootRef={root}
        triggerRef={trigger}
        headingRef={heading}
        onToggle={() => n.setOpen(!n.open)}
        onMarkAll={n.markAll}
        onLoadMore={n.loadMore}
        onRetry={n.retry}
        onNavigate={() => n.setOpen(false)}
      />
    </div>
  );
}
