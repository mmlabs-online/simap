import type { CSSProperties, Ref } from "react";
import type { Emote } from "@/lib/realtime/emotes";
import { EMOTE_BOX } from "@/lib/sprites/emote-layout";
import { emotesCopy } from "../copy/emotes";

/**
 * The emote over a character (PRE-11): a fixed screen-px box, so it keeps its size at every zoom. It sits below name
 * tags (z-10) and bubbles (z-30) and never takes the pointer. Callers key it with `seq` so a new emote pops again.
 */
export function EmoteBadge({
  emote,
  name,
  style,
  badgeRef,
  className = "",
}: {
  emote: Emote;
  name: string;
  style?: CSSProperties;
  badgeRef?: Ref<HTMLSpanElement>;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={emotesCopy.badgeLabel(name, emote)}
      data-emote={emote}
      ref={badgeRef}
      className={`emote-pop pointer-events-none absolute z-[5] flex items-center justify-center text-xl leading-none ${className}`}
      style={{ width: EMOTE_BOX, height: EMOTE_BOX, ...style }}
    >
      {emotesCopy.glyph[emote]}
    </span>
  );
}
