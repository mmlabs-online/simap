export type BodyPart =
  | { kind: "text"; text: string }
  | { kind: "link"; href: string; text: string };

export type BodyBlock =
  | { kind: "line"; parts: BodyPart[] }
  | { kind: "blank" }
  | { kind: "list"; items: BodyPart[][] };

const URL_RE = /https:\/\/[^\s<>"'`]+/g;
const TRAILING = new Set([".", ",", ";", ":", "!", "?"]);

const count = (s: string, ch: string) => s.split(ch).length - 1;

/** Trims trailing punctuation and unbalanced closing brackets off a URL candidate. */
function trimUrl(raw: string): string {
  let url = raw;
  for (;;) {
    const last = url.slice(-1);
    if (TRAILING.has(last)) url = url.slice(0, -1);
    else if (last === ")" && count(url, ")") > count(url, "(")) url = url.slice(0, -1);
    else if (last === "]" && count(url, "]") > count(url, "[")) url = url.slice(0, -1);
    else return url;
  }
}

function isHttpsUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname !== "";
  } catch {
    return false;
  }
}

/** Splits one line into text and `https://` link parts. `href` is the matched text, so what is shown is what opens. */
export function linkifyLine(text: string): BodyPart[] {
  const parts: BodyPart[] = [];
  let at = 0;
  const pushText = (t: string) => {
    if (t === "") return;
    const prev = parts[parts.length - 1];
    if (prev?.kind === "text") prev.text += t;
    else parts.push({ kind: "text", text: t });
  };
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    const url = trimUrl(m[0]);
    if (!isHttpsUrl(url)) continue;
    pushText(text.slice(at, start));
    parts.push({ kind: "link", href: url, text: url });
    at = start + url.length;
  }
  pushText(text.slice(at));
  return parts;
}

/** Plain text to blocks: line breaks kept, "- " lines grouped into lists, https URLs linked. Never produces HTML. */
export function formatAnnouncementBody(body: string): BodyBlock[] {
  const blocks: BodyBlock[] = [];
  for (const line of body.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.startsWith("- ")) {
      const item = linkifyLine(line.slice(2));
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === "list") prev.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else if (line.trim() === "") blocks.push({ kind: "blank" });
    else blocks.push({ kind: "line", parts: linkifyLine(line) });
  }
  return blocks;
}

/** Keeps the first `maxLines` non-blank lines or list items; `truncated` when more follow. */
export function collapseAnnouncementBody(
  body: string,
  maxLines = 2,
): { blocks: BodyBlock[]; truncated: boolean } {
  const out: BodyBlock[] = [];
  let shown = 0;
  let truncated = false;
  for (const block of formatAnnouncementBody(body)) {
    if (block.kind === "blank") {
      if (shown > 0 && shown < maxLines) out.push(block);
      continue;
    }
    const size = block.kind === "list" ? block.items.length : 1;
    if (shown >= maxLines) {
      truncated = true;
      break;
    }
    if (block.kind === "list" && shown + size > maxLines) {
      out.push({ kind: "list", items: block.items.slice(0, maxLines - shown) });
      shown = maxLines;
      truncated = true;
      break;
    }
    out.push(block);
    shown += size;
  }
  while (out[out.length - 1]?.kind === "blank") out.pop();
  return { blocks: out, truncated };
}
