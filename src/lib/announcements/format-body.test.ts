import { describe, expect, it } from "vitest";
import { collapseAnnouncementBody, formatAnnouncementBody, linkifyLine } from "./format-body";

const text = (t: string) => ({ kind: "text", text: t });
const link = (u: string) => ({ kind: "link", href: u, text: u });

describe("formatAnnouncementBody", () => {
  it("plain lines, blank lines, CRLF and CR", () => {
    expect(formatAnnouncementBody("a\r\n\r\nb\rc")).toEqual([
      { kind: "line", parts: [text("a")] },
      { kind: "blank" },
      { kind: "line", parts: [text("b")] },
      { kind: "line", parts: [text("c")] },
    ]);
  });

  it("groups '- ' lines; '-x' and ' - x' are plain; '- ' alone is an empty item", () => {
    expect(formatAnnouncementBody("- a\n- b\n-x\n - y\n- ")).toEqual([
      { kind: "list", items: [[text("a")], [text("b")]] },
      { kind: "line", parts: [text("-x")] },
      { kind: "line", parts: [text(" - y")] },
      { kind: "list", items: [[]] },
    ]);
  });

  it("links a URL inside a list item", () => {
    expect(formatAnnouncementBody("- see https://x.org/a")).toEqual([
      { kind: "list", items: [[text("see "), link("https://x.org/a")]] },
    ]);
  });

  it("keeps tags as text and Vietnamese unchanged", () => {
    expect(linkifyLine("<script>alert(1)</script><b>x</b>")).toEqual([
      text("<script>alert(1)</script><b>x</b>"),
    ]);
    expect(linkifyLine("Cập nhật mới")).toEqual([text("Cập nhật mới")]);
  });
});

describe("linkifyLine", () => {
  it("links https and trims trailing punctuation", () => {
    expect(linkifyLine("https://example.com/a?b=1")).toEqual([link("https://example.com/a?b=1")]);
    for (const p of [".", ",", ";", ":", "!", "?", ")"])
      expect(linkifyLine(`go https://x.org/a${p}`)).toEqual([
        text("go "),
        link("https://x.org/a"),
        text(p),
      ]);
  });

  it("keeps a balanced paren", () => {
    expect(linkifyLine("(https://x.org/a_(b))")).toEqual([
      text("("),
      link("https://x.org/a_(b)"),
      text(")"),
    ]);
  });

  it("leaves other schemes and hostless URLs as text", () => {
    for (const s of [
      "http://x",
      "javascript:alert(1)",
      "data:text/html,<b>",
      "HTTPS://X",
      "https://",
    ])
      expect(linkifyLine(s)).toEqual([text(s)]);
  });
});

describe("collapseAnnouncementBody", () => {
  it("keeps two non-blank lines and flags truncation", () => {
    const r = collapseAnnouncementBody("a\n\nb\nc");
    expect(r.truncated).toBe(true);
    expect(r.blocks).toEqual([
      { kind: "line", parts: [text("a")] },
      { kind: "blank" },
      { kind: "line", parts: [text("b")] },
    ]);
    expect(collapseAnnouncementBody("a\nb").truncated).toBe(false);
    expect(collapseAnnouncementBody("a\nb\n\n").truncated).toBe(false);
  });

  it("cuts a list at the shown items; empty body", () => {
    const r = collapseAnnouncementBody("x\n- a\n- b");
    expect(r.truncated).toBe(true);
    expect(r.blocks).toEqual([
      { kind: "line", parts: [text("x")] },
      { kind: "list", items: [[text("a")]] },
    ]);
    expect(collapseAnnouncementBody("")).toEqual({ blocks: [], truncated: false });
  });
});
