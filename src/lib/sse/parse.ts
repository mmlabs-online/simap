/** Incremental Server-Sent Events parser (pure). Feed decoded text chunks; events dispatch on a blank line. */
export type SseEvent = { event: string; data: string };

export function createSseParser(onEvent: (e: SseEvent) => void, onBytes?: () => void) {
  let buf = "";
  let event = "";
  let data: string[] = [];

  const line = (l: string) => {
    if (l === "") {
      if (data.length > 0) onEvent({ event: event || "message", data: data.join("\n") });
      event = "";
      data = [];
      return;
    }
    if (l.startsWith(":")) return;
    const i = l.indexOf(":");
    const field = i === -1 ? l : l.slice(0, i);
    let value = i === -1 ? "" : l.slice(i + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  };

  return {
    push(chunk: string) {
      onBytes?.();
      buf += chunk;
      for (;;) {
        const m = /\r\n|\r|\n/.exec(buf);
        if (!m) return;
        // A trailing CR may be the first half of CRLF: wait for the next chunk.
        if (m[0] === "\r" && m.index + 1 === buf.length) return;
        line(buf.slice(0, m.index));
        buf = buf.slice(m.index + m[0].length);
      }
    },
  };
}
