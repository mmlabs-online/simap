import { renderToStaticMarkup } from "react-dom/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { EMOTES } from "@/lib/realtime/emotes";
import { emotesCopy } from "../copy/emotes";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
import { EmotePalette } from "./EmotePalette";

const menu = (node: ReactNode): ReactElement<React.ComponentProps<typeof ActionMenu>> => {
  const kids = (isValidElement(node) ? (node.props as { children: ReactNode }).children : null) as
    | ReactNode[]
    | null;
  return kids![0] as ReactElement<React.ComponentProps<typeof ActionMenu>>;
};

describe("EmotePalette", () => {
  it("the menu lists the five emotes with labels; picking calls onSend with the key", () => {
    const onSend = vi.fn();
    const items: ActionMenuItem[] = menu(EmotePalette({ busy: false, errorCode: null, onSend }))
      .props.items;
    expect(items.map((i) => i.label)).toEqual(EMOTES.map((k) => emotesCopy.label[k]));
    items.forEach((it, i) => {
      it.onSelect();
      expect(onSend).toHaveBeenLastCalledWith(EMOTES[i]);
    });
  });

  it("trigger says Emote, is a menu button; no Send an emote row, no alert without an error", () => {
    const html = renderToStaticMarkup(
      <EmotePalette busy={false} errorCode={null} onSend={() => {}} />,
    );
    expect(html).toContain("Emote");
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('disabled=""');
  });

  it("busy disables the trigger; an error is shown as an alert", () => {
    const html = renderToStaticMarkup(
      <EmotePalette busy errorCode="too_many_emotes" onSend={() => {}} />,
    );
    expect(html.match(/disabled=""/g)).toHaveLength(1);
    expect(html).toContain('role="alert"');
    expect(html).toContain(emotesCopy.error("too_many_emotes"));
    expect(html).toContain("too fast");
  });
});
