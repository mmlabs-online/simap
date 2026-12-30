"use client";

import { useEffect, useRef } from "react";
import { EntityFormDialog } from "../EntityFormDialog";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import type { RoomChatMute } from "./useChatMute";

/** After these the same press would be refused again. */
const FINAL = new Set([
  "chat_muted",
  "already_muted",
  "mute_vote_recent",
  "not_found",
  "not_allowed",
  "room_disabled",
]);

/** Confirms the start of a vote to mute (PRE-08). There is no field, so the browser focuses Cancel. */
export function MuteVoteDialog({
  dialog,
  onClose,
  onStart,
}: {
  dialog: NonNullable<RoomChatMute["dialog"]>;
  onClose: () => void;
  onStart: () => void;
}) {
  const copy = chatCopy.mute;
  const { target, sending, errorCode } = dialog;
  const text = useRef<HTMLParagraphElement>(null);

  // The pressed button was disabled while sending; after a refusal the focus goes back to Cancel.
  useEffect(() => {
    const el = text.current?.closest("dialog");
    const focused = document.activeElement;
    if (errorCode === null || !el) return;
    if (!el.contains(focused) || focused === el || focused?.matches(":disabled")) {
      el.querySelector("button")?.focus();
    }
  }, [errorCode]);

  return (
    <EntityFormDialog
      open
      title={copy.dialogTitle}
      submitLabel={copy.confirm}
      submitting={sending}
      submittingLabel={copy.starting}
      submitDisabled={errorCode !== null && FINAL.has(errorCode)}
      dismissible={!sending}
      error={
        errorCode === null
          ? null
          : errorCode === "not_found"
            ? copy.messageGone
            : apiErrorMessage(errorCode)
      }
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <p ref={text} className="text-label font-semibold [overflow-wrap:anywhere]">
        <bdi>{target.name}</bdi>
      </p>
      <p className="text-label font-normal">{copy.dialogBody}</p>
      <p className="text-label font-normal text-text-secondary">{copy.dialogPrivacy}</p>
    </EntityFormDialog>
  );
}
