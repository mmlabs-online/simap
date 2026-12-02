import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { chatCopy } from "../copy/chat";
import { EmojiPicker } from "./EmojiPicker";

const render = (recent: string[] = []) =>
  renderToStaticMarkup(<EmojiPicker id="e" recent={recent} onPick={() => {}} onClose={() => {}} />);

describe("EmojiPicker", () => {
  it("renders search label, group buttons with accessible names, emoji buttons with aria-label=name", () => {
    const html = render();
    expect(html).toContain('role="dialog"');
    expect(html).toContain(`aria-label="${chatCopy.emojiPickerLabel}"`);
    expect(html).toContain(`aria-label="${chatCopy.emojiSearchLabel}"`);
    expect(html).toContain("text-base");
    for (const name of Object.values(chatCopy.emojiGroups))
      expect(html).toContain(`>${name}</button>`);
    expect(html).toContain('aria-label="grinning face"');
    expect(html).toContain("min-h-11");
  });
  it("the dialog is a programmatic focus target", () => {
    expect(render()).toMatch(/<div id="e" tabindex="-1" role="dialog"/);
  });
  it("shows the Recent group first only when recent is non-empty", () => {
    expect(render()).not.toContain(`>${chatCopy.emojiRecent}</button>`);
    const html = render(["👍"]);
    expect(html).toContain(`>${chatCopy.emojiRecent}</button>`);
    expect(html.indexOf(chatCopy.emojiRecent)).toBeLessThan(
      html.indexOf(chatCopy.emojiGroups.smileys),
    );
    expect(html).toContain('aria-label="thumbs up"');
    expect(html).not.toContain('aria-label="grinning face"');
  });
});
