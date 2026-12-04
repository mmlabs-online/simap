import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EMOJI_GROUPS } from "@/lib/chat/emoji-data";
import { chatCopy } from "../copy/chat";
import { EmojiPicker } from "./EmojiPicker";

const render = () =>
  renderToStaticMarkup(<EmojiPicker id="e" onPick={() => {}} onClose={() => {}} />);
const all = EMOJI_GROUPS.flatMap((g) => g.emoji);

describe("EmojiPicker", () => {
  it("renders no search input and no tabs", () => {
    const html = render();
    expect(html).not.toContain('type="search"');
    expect(html).not.toContain("aria-pressed");
    expect(html).not.toContain("Recent");
    for (const g of EMOJI_GROUPS) expect(html).not.toContain(`>${g.key}</button>`);
  });
  it("one grid with every emoji, in list order", () => {
    const html = render();
    expect(html.match(/<button /g)?.length).toBe(all.length);
    expect(html.indexOf(`aria-label="${all[0]!.name}"`)).toBeLessThan(
      html.indexOf(`aria-label="${all[1]!.name}"`),
    );
    expect(all[0]!.name).toBe("grinning face");
  });
  it("emoji buttons have accessible names", () => {
    const html = render();
    for (const e of all) expect(html).toContain(`aria-label="${e.name.replace(/'/g, "&#x27;")}"`);
    expect(html).toContain("min-h-11");
  });
  it("the dialog is a programmatic focus target", () => {
    const html = render();
    expect(html).toMatch(/<div id="e" tabindex="-1" role="dialog"/);
    expect(html).toContain(`aria-label="${chatCopy.emojiPickerLabel}"`);
  });
});
