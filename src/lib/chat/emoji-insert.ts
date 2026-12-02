const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;

/** Moves an index that sits inside a surrogate pair to the start of the pair. */
function boundary(text: string, i: number): number {
  return i > 0 && i < text.length && isLow(text.charCodeAt(i)) && isHigh(text.charCodeAt(i - 1))
    ? i - 1
    : i;
}

/** Inserts `emoji` over the selection [start, end] (UTF-16 offsets); `caret` is the offset after the emoji. */
export function insertAtCaret(
  text: string,
  start: number,
  end: number,
  emoji: string,
): { text: string; caret: number } {
  const clamp = (n: number) => Math.min(Math.max(Number.isFinite(n) ? n : 0, 0), text.length);
  const a = boundary(text, clamp(Math.min(start, end)));
  const b = boundary(text, clamp(Math.max(start, end)));
  return { text: text.slice(0, a) + emoji + text.slice(b), caret: a + emoji.length };
}
