import { emojiByChar } from "./emoji-data";

export const EMOJI_RECENT_KEY = "simap.chat.emoji-recent";
export const EMOJI_RECENT_MAX = 16;

/** Reads a stored JSON list; anything that is not a known emoji string is dropped. */
export function parseRecent(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    const out = v.filter(
      (c, i): c is string =>
        typeof c === "string" && emojiByChar(c) !== undefined && v.indexOf(c) === i,
    );
    return out.slice(0, EMOJI_RECENT_MAX);
  } catch {
    return [];
  }
}

export function pushRecent(list: string[], char: string): string[] {
  return [char, ...list.filter((c) => c !== char)].slice(0, EMOJI_RECENT_MAX);
}

export function readRecent(getStorage: () => Pick<Storage, "getItem">): string[] {
  try {
    return parseRecent(getStorage().getItem(EMOJI_RECENT_KEY));
  } catch {
    return [];
  }
}

export function writeRecent(getStorage: () => Pick<Storage, "setItem">, list: string[]): void {
  try {
    getStorage().setItem(EMOJI_RECENT_KEY, JSON.stringify(list));
  } catch {
    // Storage can be blocked; the list then lasts for this page only.
  }
}
