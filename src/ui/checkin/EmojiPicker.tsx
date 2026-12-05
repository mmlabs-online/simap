"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { EMOJI_GROUPS } from "@/lib/chat/emoji-data";
import { chatCopy } from "../copy/chat";

const ALL_EMOJI = EMOJI_GROUPS.flatMap((g) => g.emoji);

/**
 * The emoji popup above the composer row (D103): one grid of OS-rendered emoji, in list order.
 * Esc closes it; the parent returns focus to the field.
 */
export function EmojiPicker({
  id,
  onPick,
  onClose,
}: {
  id: string;
  onPick: (char: string) => void;
  onClose: () => void;
}) {
  // Focus the panel so Tab continues inside it.
  const panel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    panel.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
  };

  return (
    <div
      id={id}
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-label={chatCopy.emojiPickerLabel}
      onKeyDown={onKeyDown}
      className="absolute inset-x-0 outline-none bottom-full z-10 mb-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-card"
    >
      <div className="grid grid-cols-8 gap-1">
        {ALL_EMOJI.map((e) => (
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
    </div>
  );
}
