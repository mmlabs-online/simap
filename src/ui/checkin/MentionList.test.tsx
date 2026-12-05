import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MentionableMember } from "@/lib/chat/types";
import { chatCopy } from "../copy/chat";
import { MentionList } from "./MentionList";

const m = (id: string, displayName: string): MentionableMember => ({
  id,
  displayName,
  character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
  hasPhoto: false,
  photoVersion: 0,
});
const render = (over: Partial<Parameters<typeof MentionList>[0]> = {}) =>
  renderToStaticMarkup(
    <MentionList
      id="L"
      rows={[m("a", "Đỗ An"), m("b", "Bình")]}
      active={1}
      loading={false}
      empty={false}
      limit={false}
      onPick={() => {}}
      atlas={null}
      {...over}
    />,
  );

describe("MentionList", () => {
  it("is a labelled listbox of options with ids and aria-selected, min-h-11 rows, no button, truncated names", () => {
    const html = render();
    expect(html).toContain(`role="listbox"`);
    expect(html).toContain(`aria-label="${chatCopy.mentionListLabel}"`);
    expect(html).toContain('id="L-opt-0"');
    expect(html).toContain('id="L-opt-1"');
    expect(html.match(/role="option"/g)).toHaveLength(2);
    expect(html).toMatch(/id="L-opt-0" role="option" aria-selected="false"/);
    expect(html).toMatch(/id="L-opt-1" role="option" aria-selected="true"/);
    expect(html.match(/min-h-11/g)).toHaveLength(2);
    expect(html).not.toContain("<button");
    expect(html).toContain("truncate");
    expect(html).toContain("Đỗ An");
  });
  it("the empty and limit hints are not options", () => {
    const html = render({ rows: [], empty: true, limit: true });
    expect(html).toContain(chatCopy.mentionEmpty);
    expect(html).toContain(chatCopy.mentionLimit);
    expect(html).not.toContain('role="option"');
    expect(html).not.toContain('role="listbox"');
  });
  it("shows the loading hint", () => {
    const html = render({ rows: [], loading: true });
    expect(html).toContain(chatCopy.mentionLoading);
    expect(html).not.toContain('role="option"');
  });
});
