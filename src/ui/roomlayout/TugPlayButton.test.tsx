import { isValidElement, type ReactElement, type RefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, unmount } from "@/test/hook-harness";
import { PlayButton, TugPlayButton } from "./TugPlayButton";

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  ...(await import("@/test/hook-harness")).hookReact,
}));

const at = { x: 10, y: 20, w: 64, h: 44 };
type Props = Record<string, unknown> & { ref: RefObject<unknown> };
const button = (onPress = () => {}) =>
  render(() => PlayButton({ at, onPress })) as ReactElement<Props>;

/** A button node in a map frame; `focused` says whether it holds the focus. */
function node(focused: boolean) {
  const frame = { focus: vi.fn() };
  const self = {
    ownerDocument: { activeElement: null as unknown },
    closest: (s: string) => (s === "[data-map-frame]" ? frame : null),
  };
  self.ownerDocument.activeElement = focused ? self : null;
  return { self, frame };
}

afterEach(unmount);

describe("TugPlayButton", () => {
  it("is nothing without a place", () => {
    expect(TugPlayButton({ at: null, onPress: () => {} })).toBeNull();
    expect(isValidElement(TugPlayButton({ at, onPress: () => {} }))).toBe(true);
  });

  it("is a button that says Play, is named for the game and opens a dialog", () => {
    const onPress = vi.fn();
    const el = button(onPress);
    expect(el.type).toBe("button");
    expect(el.props).toMatchObject({
      type: "button",
      "aria-label": "Play tug-of-war",
      "aria-haspopup": "dialog",
      "data-map-tug": "",
      style: { left: 10, top: 20, width: 64 },
    });
    expect(JSON.stringify(el.props.children)).toContain("Play");
    (el.props.onClick as () => void)();
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("points down at its machine, and up from under it", () => {
    const words = (under?: true) => {
      const el = render(() => PlayButton({ at: { ...at, under }, onPress: () => {} }));
      const out = JSON.stringify(el as ReactElement<Props>);
      unmount();
      return out;
    };
    expect(words()).toContain("border-t-pixel-primary");
    expect(words()).not.toContain("border-b-pixel-primary");
    expect(words(true)).toContain("border-b-pixel-primary");
    expect(words(true)).toContain("flex-col-reverse");
  });

  it.each([true, false])("focused %s: hands the focus to the map as it goes", (focused) => {
    const el = button();
    const { self, frame } = node(focused);
    el.props.ref.current = self;
    unmount();
    expect(frame.focus.mock.calls).toEqual(focused ? [[{ preventScroll: true }]] : []);
  });
});
