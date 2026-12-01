"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  composerCheck,
  composerKeyAction,
  retryLeftS,
  type ComposerMode,
} from "@/lib/chat/composer";
import { CHAT_LIMITS } from "@/lib/chat/rate";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { checkinPopupCopy } from "../copy/checkin-popup";

export type ComposerCheckIn = { onPress: () => void; busy: boolean; errorCode: string | null };

export type ChatComposerProps = {
  mode: ComposerMode;
  draft: string;
  setDraft: (v: string) => void;
  sending: boolean;
  errorCode: string | null;
  lockedUntil: number | null;
  send: () => unknown;
  /** The in-panel Check in button (PRE-03 for the shown room); null or absent = no button. */
  checkIn?: ComposerCheckIn | null;
};

const FIELD =
  "min-w-0 w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-base text-text-primary field-sizing-content max-h-[6lh] disabled:cursor-not-allowed disabled:opacity-50";

/** One-second tick while a 429 lock runs; null when unlocked. */
function useRetryLeft(lockedUntil: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (lockedUntil === null) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [lockedUntil]);
  if (lockedUntil === null) return null;
  const left = retryLeftS(lockedUntil, now);
  return left > 0 ? left : null;
}

/** The composer under the message list (PRE-08). Pure apart from the lock tick and the focus after check-in. */
export function ChatComposer({
  mode,
  draft,
  setDraft,
  sending,
  errorCode,
  lockedUntil,
  send,
  checkIn = null,
}: ChatComposerProps) {
  const noteId = useId();
  const field = useRef<HTMLTextAreaElement | null>(null);
  const composing = useRef(false);
  const pressed = useRef(false);
  const left = useRetryLeft(lockedUntil);

  useEffect(() => {
    if (mode === "compose" && pressed.current) {
      pressed.current = false;
      field.current?.focus();
    }
  }, [mode]);

  if (mode === "hidden") return null;
  if (mode === "readOnly") {
    return (
      <p className="shrink-0 border-t border-border pt-2 text-label text-text-secondary">
        {chatCopy.superAdminReadOnly}
      </p>
    );
  }

  const check = composerCheck(draft);
  const disabledMode = mode === "needsCheckin";
  const blocked = disabledMode || !check.canSend || sending || left !== null;
  const shownError = errorCode ?? (check.hint !== null && !disabledMode ? check.hint : null);

  const secondRow =
    (disabledMode && checkIn !== null) || left !== null || (!disabledMode && check.showCount);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const action = composerKeyAction({
      key: e.key,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      isComposing: e.nativeEvent.isComposing,
      keyCode: e.keyCode,
      composing: composing.current,
    });
    if (action !== "send") return;
    e.preventDefault();
    if (!blocked) void send();
  };

  return (
    <form
      className="flex shrink-0 flex-col gap-2 border-t border-border pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) void send();
      }}
    >
      {disabledMode && (
        <p id={noteId} className="text-label text-text-secondary">
          {chatCopy.notCheckedIn}
        </p>
      )}
      <label className="sr-only" htmlFor={`${noteId}-field`}>
        {chatCopy.composerLabel}
      </label>
      <div className="flex items-end gap-2">
        <textarea
          id={`${noteId}-field`}
          ref={field}
          rows={1}
          value={draft}
          disabled={disabledMode}
          aria-describedby={disabledMode ? noteId : undefined}
          placeholder={chatCopy.composerPlaceholder}
          enterKeyHint="send"
          className={`${FIELD} flex-1`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            // Safari fires the committing Enter keydown after compositionend.
            window.setTimeout(() => {
              composing.current = false;
            }, 0);
          }}
        />
        <Button
          type="submit"
          variant="filled"
          size="sm"
          className="shrink-0"
          disabled={blocked}
          aria-busy={sending}
        >
          {sending ? chatCopy.sending : chatCopy.send}
        </Button>
      </div>
      {shownError !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(shownError)}
        </p>
      )}
      {secondRow && (
        <div className="flex items-center gap-2">
          {disabledMode && checkIn !== null && (
            <Button
              variant="tonal"
              size="sm"
              disabled={checkIn.busy}
              aria-busy={checkIn.busy}
              onClick={() => {
                pressed.current = true;
                checkIn.onPress();
              }}
            >
              {checkinPopupCopy.button.checkIn}
            </Button>
          )}
          {left !== null && (
            <span aria-hidden="true" className="text-caption text-text-secondary">
              {chatCopy.retryIn(left)}
            </span>
          )}
          {!disabledMode && check.showCount && (
            <span
              aria-hidden="true"
              className={`ml-auto text-caption ${check.over ? "font-semibold text-danger" : "text-text-secondary"}`}
            >
              {chatCopy.counter(check.count, CHAT_LIMITS.maxBodyCodePoints)}
            </span>
          )}
        </div>
      )}
      {disabledMode && checkIn?.errorCode != null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(checkIn.errorCode)}
        </p>
      )}
      <p role="status" className="sr-only">
        {check.over ? chatCopy.overLimitSr(CHAT_LIMITS.maxBodyCodePoints) : null}
      </p>
    </form>
  );
}
