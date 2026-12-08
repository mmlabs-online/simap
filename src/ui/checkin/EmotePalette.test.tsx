import { renderToStaticMarkup } from "react-dom/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { EMOTES } from "@/lib/realtime/emotes";
import { EmotePalette } from "./EmotePalette";

const collect = (node: ReactNode, out: ReactElement<Record<string, unknown>>[] = []) => {
  if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown>>;
    out.push(el);
    collect(el.props.children as ReactNode, out);
  }
  return out;
};

describe("EmotePalette", () => {
  it("five buttons with accessible names; click calls onSend with the key", () => {
    const onSend = vi.fn();
    const tree = EmotePalette({ busy: false, errorCode: null, onSend });
    const buttons = collect(tree).filter((e) => e.type === "button");
    expect(buttons).toHaveLength(5);
    buttons.forEach((b, i) => {
      expect(typeof b.props["aria-label"]).toBe("string");
      (b.props.onClick as () => void)();
      expect(onSend).toHaveBeenLastCalledWith(EMOTES[i]);
    });
    const html = renderToStaticMarkup(
      <EmotePalette busy={false} errorCode={null} onSend={onSend} />,
    );
    expect(html).toContain('aria-label="Thumbs up"');
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain('role="alert"');
  });

  it("disabled while busy; an error is shown as an alert", () => {
    const html = renderToStaticMarkup(
      <EmotePalette busy errorCode="too_many_emotes" onSend={() => {}} />,
    );
    expect(html.match(/disabled=""/g)).toHaveLength(5);
    expect(html).toContain('role="alert"');
    expect(html).toContain("too fast");
  });
});
