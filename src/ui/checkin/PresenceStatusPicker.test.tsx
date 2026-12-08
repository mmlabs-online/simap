import { renderToStaticMarkup } from "react-dom/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { presenceCopy } from "../copy/presence";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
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
const items = (p: Partial<P> = {}): ActionMenuItem[] => {
  const root = PresenceStatusPicker(props(p));
  const kids = (isValidElement(root) ? (root.props as { children: ReactNode }).children : null) as
    | ReactNode[]
    | null;
  return (kids![0] as ReactElement<React.ComponentProps<typeof ActionMenu>>).props.items;
};

describe("PresenceStatusPicker", () => {
  it("trigger shows Set status when none, icon and label when set", () => {
    expect(html()).toContain(presenceCopy.status.trigger);
    expect(html()).toContain('aria-haspopup="menu"');
    const h = html({ current: "need_help" });
    expect(h).toContain("Need help");
    expect(h).toContain("<svg");
    expect(h).not.toContain(presenceCopy.status.trigger);
  });
  it("offers the four statuses in order, Clear when one is set; items with labels, the current one marked; Clear only when set, calling onPick(null)", () => {
    expect(items().map((i) => i.label)).toEqual(["Busy", "In call", "Chill", "Need help"]);
    const picked: unknown[] = [];
    const set = items({ current: "busy", onPick: (s) => picked.push(s) });
    expect(set.map((i) => i.label)).toEqual([
      ...Object.values(presenceCopy.status.label),
      presenceCopy.status.clear,
    ]);
    expect(set.filter((i) => i.current).map((i) => i.key)).toEqual(["busy"]);
    set[1].onSelect();
    set[4].onSelect();
    expect(picked).toEqual(["in_call", null]);
  });
  it("busy disables the trigger; errorCode shows role=alert text", () => {
    expect(html({ busy: true }).match(/disabled=""/g)).toHaveLength(1);
    const h = html({ errorCode: "not_checked_in" });
    expect(h).toContain('role="alert"');
    expect(h).toContain(presenceCopy.statusError("not_checked_in"));
    expect(html()).not.toContain('role="alert"');
  });
});
