import type { KeyboardEvent, ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { MoveButtons } from "./MoveButtons";

type Handler = ((e: KeyboardEvent) => void) | undefined;
type ButtonProps = { onClick: () => void; onKeyDown: Handler; onKeyUp: Handler };

/** The attack button's handlers, and what was chosen through them. */
function attack(available = true) {
  const onChoose = vi.fn();
  const group = MoveButtons({ chosen: null, available, onChoose }) as ReactElement<{
    children: ReactElement<ButtonProps>[];
  }>;
  return { props: group.props.children[0]!.props, onChoose };
}

/** A key event and whether the browser's own click was prevented. */
function key(name: string, repeat = false) {
  const preventDefault = vi.fn();
  return {
    event: { key: name, repeat, preventDefault } as unknown as KeyboardEvent,
    preventDefault,
  };
}

describe("move buttons and held keys", () => {
  it.each(["Enter", " "])("one press of %j chooses once, without the browser's click", (name) => {
    const b = attack();
    const down = key(name);
    const up = key(name);
    b.props.onKeyDown?.(down.event);
    b.props.onKeyUp?.(up.event);
    expect(b.onChoose.mock.calls).toEqual([["attack"]]);
    expect(down.preventDefault).toHaveBeenCalled();
    expect(up.preventDefault).toHaveBeenCalled();
  });

  it.each(["Enter", " "])("a repeated %j chooses nothing and clicks nothing", (name) => {
    const b = attack();
    const repeated = key(name, true);
    b.props.onKeyDown?.(repeated.event);
    expect(b.onChoose).not.toHaveBeenCalled();
    expect(repeated.preventDefault).toHaveBeenCalled();
  });

  it("an unavailable move takes neither a key nor a click", () => {
    const b = attack(false);
    b.props.onKeyDown?.(key("Enter").event);
    b.props.onClick();
    expect(b.onChoose).not.toHaveBeenCalled();
  });

  it("other keys are left alone, and a click still chooses", () => {
    const b = attack();
    const tab = key("Tab");
    b.props.onKeyDown?.(tab.event);
    expect(tab.preventDefault).not.toHaveBeenCalled();
    b.props.onClick();
    expect(b.onChoose.mock.calls).toEqual([["attack"]]);
  });
});
