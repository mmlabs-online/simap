"use client";

import { useEffect, useId, useRef } from "react";
import { formatAnnouncementBody } from "@/lib/announcements/format-body";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { Button } from "../Button";
import { announcementsCopy } from "../copy/announcements";
import { Icon } from "../Icon";
import { AnnouncementBody } from "./AnnouncementBody";

const copy = announcementsCopy;

/** Read-only dialog for the help-button entry: the current announcement (closed or not), or "Nothing new right now". */
export function WhatsNewDialog({
  open,
  announcement,
  onClose,
}: {
  open: boolean;
  announcement: MemberAnnouncement | null;
  onClose: () => void;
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
        if (pressedOnScrim.current && e.target === e.currentTarget) onClose();
        pressedOnScrim.current = false;
      }}
      className="m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-md overflow-auto rounded-2xl bg-surface p-0 text-text-primary shadow-dialog"
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className="flex flex-col gap-3 px-6 py-6">
        {announcement ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Icon name="auto_awesome" size={18} className="text-info" />
              <span className="text-caption font-semibold">{copy.banner.label}</span>
              {announcement.versionLabel && (
                <span
                  title={copy.banner.version(announcement.versionLabel)}
                  className="rounded-sm border border-info/40 px-2 font-mono text-caption"
                >
                  {announcement.versionLabel}
                </span>
              )}
            </div>
            <h2 id={titleId} className="text-subtitle text-text-primary [overflow-wrap:anywhere]">
              {announcement.title}
            </h2>
            <AnnouncementBody
              blocks={formatAnnouncementBody(announcement.body)}
              className="text-label"
            />
          </>
        ) : (
          <>
            <h2 id={titleId} className="text-subtitle text-text-primary">
              {copy.help.dialogTitle}
            </h2>
            <p className="text-label text-text-secondary">{copy.help.empty}</p>
          </>
        )}
        <div className="flex justify-end">
          <Button variant="tonal" onClick={onClose}>
            {copy.help.close}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
