import type { Emote } from "@/lib/realtime/emotes";
import { apiErrorMessage } from "./api";

/** English strings of the emote palette and badge (PRE-11, D36). The glyphs are OS emoji characters. */
export const emotesCopy = {
  trigger: "Emote",
  menuLabel: "Send an emote",
  label: {
    wave: "Wave",
    thumbs_up: "Thumbs up",
    heart: "Heart",
    laugh: "Laugh",
    coffee: "Coffee",
  } satisfies Record<Emote, string>,
  glyph: {
    wave: "👋",
    thumbs_up: "👍",
    heart: "❤️",
    laugh: "😂",
    coffee: "☕",
  } satisfies Record<Emote, string>,
  /** The accessible name of the badge over a character. */
  badgeLabel: (name: string, emote: Emote) => `${name}: ${emotesCopy.label[emote]}`,
  /** The refusal shown under the palette. */
  error: (code: string) =>
    code === "not_checked_in" || code === "not_checked_in_here"
      ? "Check in to this room to send an emote."
      : apiErrorMessage(code),
} as const;
