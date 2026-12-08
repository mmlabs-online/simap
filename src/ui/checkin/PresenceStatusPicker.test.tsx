import { renderToStaticMarkup } from "react-dom/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { presenceCopy } from "../copy/presence";
import { PresenceStatusPicker } from "./PresenceStatusPicker";

type P = Parameters<typeof PresenceStatusPicker>[0];
const props = (p: Partial<P> = {}): P => ({
  current: null,
  busy: false,
  errorCode: null,
  onPick: () => {},
  ...p,
});
const html = (p: Partial<P> = {}) => renderToStaticMarkup(<PresenceStatusPicker {...props(p)} />);

/** Collects the buttons of the (function-free) element tree. */
function buttons(node: ReactNode, out: ReactElement<any>[] = []) {
  if (Array.isArray(node)) node.forEach((n) => buttons(n, out));
  else if (isValidElement(node)) {
    const el = node as ReactElement<any>;
    if (el.type === "button") out.push(el);
    buttons(el.props.children, out);
  }
  return out;
}

describe("PresenceStatusPicker", () => {
  it("four options with visible labels; aria-pressed on the current one", () => {
    const h = html({ current: "lunch" });
    for (const l of Object.values(presenceCopy.status.label)) expect(h).toContain(l);
    expect(h.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(h.match(/aria-pressed="false"/g)).toHaveLength(3);
    expect(h).toContain(presenceCopy.status.legend);
  });
  it("clicking an option calls onPick(key); Clear status shown only when set and calls onPick(null)", () => {
    const picked: unknown[] = [];
    const onPick = (s: unknown) => picked.push(s);
    expect(html()).not.toContain(presenceCopy.status.clear);
    const tree = PresenceStatusPicker(props({ current: "busy", onPick: onPick as P["onPick"] }));
    const b = buttons(tree);
    expect(b).toHaveLength(5);
    b[1].props.onClick();
    b[4].props.onClick();
    expect(picked).toEqual(["meeting", null]);
    expect(html({ current: "busy" })).toContain(presenceCopy.status.clear);
  });
  it("busy disables the buttons; errorCode shows role=alert text", () => {
    expect(html({ busy: true }).match(/disabled=""/g)).toHaveLength(4);
    const h = html({ errorCode: "not_checked_in" });
    expect(h).toContain('role="alert"');
    expect(h).toContain(presenceCopy.statusError("not_checked_in"));
    expect(html()).not.toContain('role="alert"');
  });
});
