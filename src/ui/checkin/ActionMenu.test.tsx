import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActionMenu, keyAction, nextIndex } from "./ActionMenu";

const items = [
  { key: "a", label: "Alpha", onSelect: () => {} },
  { key: "b", label: "Beta", current: true, onSelect: () => {} },
];

describe("ActionMenu", () => {
  it("closed trigger has aria-haspopup=menu, aria-expanded=false and a 44 px target", () => {
    const h = renderToStaticMarkup(<ActionMenu label="L" trigger="Open" items={items} />);
    expect(h).toContain('aria-haspopup="menu"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain("min-h-control");
    expect(h).not.toContain('role="menu"');
  });
  it("disabled disables the trigger", () => {
    expect(
      renderToStaticMarkup(<ActionMenu label="L" trigger="Open" items={items} disabled />),
    ).toContain('disabled=""');
  });
  it("key helper: ArrowDown/Up wrap, Home/End", () => {
    expect(nextIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextIndex("ArrowUp", 0, 3)).toBe(2);
    expect(nextIndex("Home", 2, 3)).toBe(0);
    expect(nextIndex("End", 0, 3)).toBe(2);
    expect(nextIndex("x", 0, 3)).toBeNull();
    expect(nextIndex("ArrowDown", 0, 0)).toBeNull();
  });
  it("key helper: arrows open the closed menu; Escape and Tab close the open one", () => {
    expect(keyAction("ArrowDown", false)).toBe("open-first");
    expect(keyAction("ArrowUp", false)).toBe("open-last");
    expect(keyAction("Escape", true)).toBe("close");
    expect(keyAction("Tab", true)).toBe("close");
    expect(keyAction("Escape", false)).toBeNull();
    expect(keyAction("ArrowDown", true)).toBeNull();
  });
});
