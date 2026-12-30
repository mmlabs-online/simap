"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type SyntheticEvent,
} from "react";
import {
  composerCheck,
  composerKeyAction,
  composerSendable,
  type ComposerMode,
} from "@/lib/chat/composer";
import { classifyPaste } from "@/lib/chat/image-input";
import { closesOnFocusOut } from "@/lib/chat/emoji-keys";
import { insertAtCaret } from "@/lib/chat/emoji-insert";
import { mentionKeyAction } from "@/lib/chat/mention-picker";
import { untilTime, type MuteView } from "@/lib/chat/mute-view";
import { activeMentionQuery, applyPick, canAddPick, type MentionPick } from "@/lib/chat/mentions";
import type { PostTokenSource } from "@/lib/chat/post-token";
import { CHAT_LIMITS } from "@/lib/chat/rate";
import type { MentionableMember } from "@/lib/chat/types";
import type { Atlas } from "../roomlayout/loadAtlas";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { checkinPopupCopy } from "../copy/checkin-popup";
import { ChatCheckSlot } from "./ChatCheckSlot";
import { chatErrorMessage } from "./chat-image";
import { EmojiPicker } from "./EmojiPicker";
import { MentionList, mentionOptionId } from "./MentionList";
import { useMentionSuggest, type SearchMentions } from "./useMentionSuggest";
import { useSecondsLeft } from "./useSecondsLeft";

export type ComposerCheckIn = { onPress: () => void; busy: boolean; errorCode: string | null };

/** The attached image of the composer (the part of `useChatImage` the composer reads). */
export type ComposerImage = {
  attachment: { previewUrl: string } | null;
  preparing: boolean;
  error: string | null;
  notice: string | null;
  attach: (file: Blob, notice?: string | null) => unknown;
  remove: () => void;
};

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
  /** SIM-101.2: @ suggestions. Absent = no suggestions. */
  searchMentions?: SearchMentions;
  /** Members picked so far (kept by the composer state). */
  picks?: MentionPick[];
  addPick?: (pick: MentionPick, draft: string) => void;
  mentionPhotoUrl?: (memberId: string) => string | null;
  atlas?: Atlas | null;
  /** PRE-08 Images: paste attaches an image; no image state = text only. */
  image?: ComposerImage;
  /** D272: the security check of a post. No site key (or no prop) = no widget. `open` = a challenge is shown. */
  check?: { siteKey: string | null; source: PostTokenSource; open: boolean };
  /** The viewer's voted mute, for the note of the `muted` mode. */
  mutedUntil?: MuteView["mine"];
};

const FIELD =
  "min-w-0 w-full resize-none rounded-lg border border-border px-3 py-2 text-base text-text-primary field-sizing-content max-h-[6lh] disabled:cursor-not-allowed disabled:opacity-50";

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
  searchMentions,
  picks = [],
  addPick,
  mentionPhotoUrl,
  atlas = null,
  image,
  check: postCheck,
  mutedUntil = null,
}: ChatComposerProps) {
  const noteId = useId();
  const field = useRef<HTMLTextAreaElement | null>(null);
  const composing = useRef(false);
  const pressed = useRef(false);
  const left = useSecondsLeft(lockedUntil);
  const muteLeft = useSecondsLeft(mutedUntil?.until ?? null);
  const suggest = useMentionSuggest(searchMentions);
  const { state: picker, view } = suggest;
  const listId = `${noteId}-mentions`;
  const caret = useRef<number | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const emojiId = `${noteId}-emoji`;

  useLayoutEffect(() => {
    if (caret.current === null) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [draft]);

  const refresh = (el: HTMLTextAreaElement | null) => {
    const q =
      el && mode === "compose"
        ? activeMentionQuery(el.value, el.selectionStart, el.selectionEnd, composing.current)
        : null;
    suggest.update(q === null ? null : q.query);
  };
  const onCaret = (e: SyntheticEvent<HTMLTextAreaElement>) => refresh(e.currentTarget);

  const pick = (m: MentionableMember) => {
    const el = field.current;
    const q = el && activeMentionQuery(el.value, el.selectionStart, el.selectionEnd, false);
    if (!el || !q) return;
    if (!canAddPick(el.value, picks, m.id)) {
      suggest.dispatch({ type: "limit" });
      return;
    }
    const r = applyPick(el.value, q, m.displayName);
    caret.current = r.caret;
    setDraft(r.text);
    addPick?.({ memberId: m.id, ...r.pick }, r.text);
    suggest.close();
  };

  useEffect(() => {
    if (!emojiOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [emojiOpen]);

  // A mute disables Send and removes the emoji button and panel: focus on one of them goes to the field. Read while
  // rendering, the last moment before they leave; the same box holds the field.
  const takeFocus = useRef(false);
  if (mode === "muted" && typeof document !== "undefined") {
    const focused = document.activeElement;
    if (focused !== field.current && box.current?.contains(focused)) takeFocus.current = true;
  }
  useLayoutEffect(() => {
    if (!takeFocus.current) return;
    takeFocus.current = false;
    field.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (mode === "compose") return;
    setEmojiOpen(false);
    suggest.close();
  }, [mode]);

  const pickEmoji = (char: string) => {
    const el = field.current;
    if (!el) return;
    const r = insertAtCaret(el.value, el.selectionStart, el.selectionEnd, char);
    caret.current = r.caret;
    setDraft(r.text);
    setEmojiOpen(false);
    // Focus after the state flush so the caret restore (layout effect on draft) lands in a focused field.
    window.requestAnimationFrame(() => field.current?.focus());
  };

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
  const muted = mode === "muted";
  const imageState = image?.preparing ? "preparing" : image?.attachment ? "ready" : "none";
  const blocked =
    disabledMode || muted || !composerSendable(check, imageState) || sending || left !== null;
  // The note of a mute is the one message of that state.
  const shownError = muted
    ? null
    : (errorCode ?? image?.error ?? (check.hint !== null && !disabledMode ? check.hint : null));
  const imageStatus = image?.notice
    ? image.notice
    : image?.preparing
      ? chatCopy.imagePreparing
      : image?.attachment
        ? chatCopy.imageAttached
        : null;

  const lockShown = left !== null && !muted;
  const secondRow =
    (disabledMode && checkIn !== null) || lockShown || (!disabledMode && check.showCount);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const info = {
      key: e.key,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      isComposing: e.nativeEvent.isComposing,
      keyCode: e.keyCode,
      composing: composing.current,
    };
    const pending = picker.pending && picker.query !== null && !picker.dismissed;
    const m = mentionKeyAction(info, { hasFreshOptions: view.fresh, pending });
    if (m !== "none") {
      if (m !== "closeNewline") e.preventDefault();
      if (m === "close") e.stopPropagation();
      if (m === "next" || m === "prev")
        suggest.dispatch({ type: "move", delta: m === "next" ? 1 : -1 });
      else if (m === "pick") pick(view.rows[picker.active]!);
      else if (m === "close" || m === "closeNewline") suggest.dispatch({ type: "dismiss" });
      return;
    }
    const action = composerKeyAction(info);
    if (action !== "send") return;
    e.preventDefault();
    if (!blocked) void send();
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (mode !== "compose" || !image) return;
    const items = Array.from(e.clipboardData.items ?? []);
    const files = Array.from(e.clipboardData.files ?? []);
    const c = classifyPaste({
      itemKinds: items.map((i) => ({ kind: i.kind, type: i.type })),
      fileTypes: files.map((f) => f.type),
    });
    if (c.kind !== "image") return;
    // getAsFile must run now: the clipboard is not readable after the event returns.
    const file = c.source === "items" ? items[c.index]!.getAsFile() : (files[c.index] ?? null);
    if (!file) return;
    e.preventDefault();
    void image.attach(file, c.several ? chatCopy.imageOnlyOne : null);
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
      {muted && mutedUntil && (
        <p id={noteId} className="text-label text-text-secondary">
          {chatCopy.mute.note(untilTime(mutedUntil.endsAt))}{" "}
          {muteLeft !== null && (
            <span aria-hidden="true" className="whitespace-nowrap">
              {muteLeft < 60
                ? chatCopy.mute.secondsLeft(muteLeft)
                : chatCopy.mute.minutesLeft(Math.ceil(muteLeft / 60))}
            </span>
          )}
        </p>
      )}
      <label className="sr-only" htmlFor={`${noteId}-field`}>
        {chatCopy.composerLabel}
      </label>
      {image?.attachment && (mode === "compose" || muted) && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-1">
          <button
            type="button"
            aria-label={chatCopy.removeImage}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-xl"
            onClick={() => {
              image.remove();
              field.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
          <img
            src={image.attachment.previewUrl}
            alt="" // copy-ok: decorative preview, the chip text names it
            draggable={false}
            className="size-12 shrink-0 rounded object-cover"
          />
          <span className="text-label text-text-secondary">{chatCopy.imageChip}</span>
        </div>
      )}
      <div
        className="relative"
        ref={box}
        onKeyDown={(e) => {
          // Esc while focus is on the emoji button (the panel handles its own Esc and stops it).
          if (!emojiOpen || e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          setEmojiOpen(false);
          field.current?.focus();
        }}
        onBlur={(e) => {
          const next = e.relatedTarget;
          if (
            emojiOpen &&
            closesOnFocusOut(
              next instanceof Node,
              next instanceof Node && !!box.current?.contains(next),
            )
          )
            setEmojiOpen(false);
        }}
      >
        {mode === "compose" && emojiOpen && (
          <EmojiPicker
            id={emojiId}
            onPick={pickEmoji}
            onClose={() => {
              setEmojiOpen(false);
              field.current?.focus();
            }}
          />
        )}
        {mode === "compose" && view.visible && (
          <MentionList
            id={listId}
            rows={view.rows}
            active={picker.active}
            loading={view.loading}
            empty={view.empty}
            limit={view.limit}
            onPick={pick}
            photoUrl={mentionPhotoUrl}
            atlas={atlas}
          />
        )}
        <div className="flex items-end gap-2">
          <textarea
            id={`${noteId}-field`}
            ref={field}
            rows={1}
            value={draft}
            disabled={disabledMode}
            readOnly={muted}
            aria-describedby={disabledMode || muted ? noteId : undefined}
            placeholder={chatCopy.composerPlaceholder}
            enterKeyHint={view.fresh ? "enter" : "send"}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={view.fresh}
            aria-controls={view.fresh ? listId : undefined}
            aria-activedescendant={view.fresh ? mentionOptionId(listId, picker.active) : undefined}
            className={`${FIELD} flex-1 ${muted ? "bg-disabled-bg" : "bg-surface"}`}
            onChange={(e) => {
              setEmojiOpen(false);
              setDraft(e.target.value);
              onCaret(e);
            }}
            onSelect={onCaret}
            onKeyUp={onCaret}
            onClick={onCaret}
            onFocus={() => setEmojiOpen(false)}
            onBlur={() => suggest.close()}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              // Safari fires the committing Enter keydown after compositionend.
              window.setTimeout(() => {
                composing.current = false;
                refresh(field.current);
              }, 0);
            }}
          />
          {mode === "compose" && (
            <button
              type="button"
              aria-label={chatCopy.emojiButton}
              aria-haspopup="dialog"
              aria-expanded={emojiOpen}
              aria-controls={emojiOpen ? emojiId : undefined}
              className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-xl"
              onClick={() => {
                suggest.close();
                setEmojiOpen((o) => !o);
              }}
            >
              <span aria-hidden="true">🙂</span>
            </button>
          )}
          <Button
            type="submit"
            variant="filled"
            size="sm"
            className="shrink-0"
            disabled={blocked}
            aria-busy={sending || imageState === "preparing"}
          >
            {sending
              ? chatCopy.sending
              : imageState === "preparing"
                ? chatCopy.preparing
                : chatCopy.send}
          </Button>
        </div>
      </div>
      {mode === "compose" && postCheck?.siteKey && (
        <>
          <ChatCheckSlot
            siteKey={postCheck.siteKey}
            source={postCheck.source}
            open={postCheck.open}
          />
          <p role="status" className="text-label text-text-secondary empty:hidden">
            {postCheck.open ? chatCopy.checkPrompt : null}
          </p>
        </>
      )}
      {shownError !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {chatErrorMessage(shownError)}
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
          {lockShown && (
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
      <p role="status" className="text-label text-text-secondary empty:hidden">
        {imageStatus}
      </p>
      <p role="status" className="sr-only">
        {view.limit
          ? chatCopy.mentionLimit
          : view.fresh
            ? chatCopy.mentionCountSr(view.rows.length)
            : view.empty
              ? chatCopy.mentionEmpty
              : null}
      </p>
      <p role="status" className="sr-only">
        {check.over ? chatCopy.overLimitSr(CHAT_LIMITS.maxBodyCodePoints) : null}
      </p>
    </form>
  );
}
