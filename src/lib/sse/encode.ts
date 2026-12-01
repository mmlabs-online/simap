/** Server-Sent Events frame encoders (pure). Every frame ends with a blank line. */

export const encodeRetry = (ms: number): string => `retry: ${Math.max(0, Math.trunc(ms))}\n`;

/** `event: <name>` plus one `data:` line per line of `data`. */
export function encodeEvent(name: string, data: string): string {
  if (name === "" || /[\r\n]/.test(name)) throw new RangeError("encodeEvent: bad event name");
  const lines = data.split(/\r\n|\r|\n/).map((l) => `data: ${l}\n`);
  return `event: ${name}\n${lines.join("")}\n`;
}

/** A comment frame (keeps the connection alive; ignored by clients). */
export function encodeComment(text: string): string {
  return `${text
    .split(/\r\n|\r|\n/)
    .map((l) => `: ${l}\n`)
    .join("")}\n`;
}
