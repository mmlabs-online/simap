"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { EMOJI_GROUPS, emojiByChar, searchEmoji, type Emoji } from "@/lib/chat/emoji-data";
import { pickerKeyAction } from "@/lib/chat/emoji-keys";
import { chatCopy } from "../copy/chat";

const RECENT = "recent";
const TAB =
  "min-h-11 shrink-0 rounded-lg border px-3 text-label text-text-primary aria-pressed:border-pixel-primary aria-pressed:bg-tile border-border";

/**
 * The emoji popup above the composer row (D103): a search field, group tabs and a grid of OS-rendered emoji.
 * Esc closes it; the parent returns focus to the field.
 */
export function EmojiPicker({
  id,
  onPick,
  onClose,
  recent,
}: {
  id: string;
  onPick: (char: string) => void;
  onClose: () => void;
  recent: string[];
}) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const recentEmoji = recent.flatMap((c) => emojiByChar(c) ?? []);
  const active = chosen ?? (recentEmoji.length > 0 ? RECENT : EMOJI_GROUPS[0]!.key);
  const searching = query.trim() !== "";
  const shown: Emoji[] = searching
    ? searchEmoji(query)
    : active === RECENT
      ? recentEmoji
      : (EMOJI_GROUPS.find((g) => g.key === active)?.emoji ?? []);

  // Focus the panel (not the search field: that would raise the touch keyboard) so Tab continues inside it.
  const panel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    panel.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const action = pickerKeyAction(e.key, e.target instanceof HTMLInputElement, shown.length > 0);
    if (action === "none") return;
    e.preventDefault();
    e.stopPropagation();
    if (action === "close") onClose();
    else if (action === "pickFirst") onPick(shown[0]!.char);
  };

  return (
    <div
      id={id}
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-label={chatCopy.emojiPickerLabel}
      onKeyDown={onKeyDown}
      className="absolute inset-x-0 outline-none bottom-full z-10 mb-1 flex max-h-64 flex-col gap-2 overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-card"
    >
      <input
        type="search"
        aria-label={chatCopy.emojiSearchLabel}
        placeholder={chatCopy.emojiSearchPlaceholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-base text-text-primary"
      />
      {!searching && (
        <div className="flex gap-1 overflow-x-auto">
          {recentEmoji.length > 0 && (
            <button
              type="button"
              className={TAB}
              aria-pressed={active === RECENT}
              onClick={() => setChosen(RECENT)}
            >
              {chatCopy.emojiRecent}
            </button>
          )}
          {EMOJI_GROUPS.map((g) => (
            <button
              key={g.key}
              type="button"
              className={TAB}
              aria-pressed={active === g.key}
              onClick={() => setChosen(g.key)}
            >
              {chatCopy.emojiGroups[g.key]}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="px-1 text-label text-text-secondary">{chatCopy.emojiNoResults}</p>
      ) : (
        <div className="grid grid-cols-8 gap-1">
          {shown.map((e) => (
            <button
              key={e.char}
              type="button"
              aria-label={e.name}
              title={e.name}
              className="flex min-h-11 items-center justify-center rounded-lg text-xl hover:bg-tile"
              onClick={() => onPick(e.char)}
            >
              {e.char}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
