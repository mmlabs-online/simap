"use client";

import { useEffect, useId, useRef } from "react";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { Button } from "../Button";
import { announcementsCopy } from "../copy/announcements";
import { AnnouncementCard } from "./AnnouncementCard";

const copy = announcementsCopy;

/**
 * Modal "What's new" dialog (NTF-02): the auto popup on page load and the help-button entry (the current announcement,
 * closed or not, or "Nothing new right now"). `closeOnBackdrop={false}` makes a scrim click do nothing.
 */
export function WhatsNewDialog({
  open,
  announcement,
  onClose,
  closeOnBackdrop = true,
  showReadAgain = true,
}: {
  open: boolean;
  announcement: MemberAnnouncement | null;
  onClose: () => void;
  closeOnBackdrop?: boolean;
  /** The "Read again: Help -> What's new" hint; hidden in the help entry, where the reader already is. */
  showReadAgain?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    el.showModal();
    return () => el.close();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        if (closeOnBackdrop && pressedOnScrim.current && e.target === e.currentTarget) onClose();
        pressedOnScrim.current = false;
      }}
      className="m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-md overflow-hidden rounded-2xl bg-cream p-0 text-text-primary shadow-dialog backdrop:bg-black/40"
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      {announcement ? (
        <AnnouncementCard
          title={announcement.title}
          versionLabel={announcement.versionLabel}
          body={announcement.body}
          titleId={titleId}
          onClose={onClose}
          showReadAgain={showReadAgain}
        />
      ) : (
        <div className="flex flex-col gap-3 px-6 py-6">
          <h2 id={titleId} className="text-subtitle text-text-primary">
            {copy.help.dialogTitle}
          </h2>
          <p className="text-label text-text-secondary">{copy.help.empty}</p>
          <div className="flex justify-end">
            <Button variant="tonal" onClick={onClose}>
              {copy.help.close}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
