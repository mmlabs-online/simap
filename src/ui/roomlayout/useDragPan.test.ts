import { describe, expect, it, vi } from "vitest";
import {
  createDragPan,
  createSpaceTracker,
  spaceBelongsTo,
  type PanEvent,
  type PanFrame,
  type PanOptions,
} from "./useDragPan";

function setup(options: PanOptions = {}) {
  const frame: PanFrame = {
    scrollLeft: 100,
    scrollTop: 50,
    scrollWidth: 1000,
    clientWidth: 400,
    scrollHeight: 800,
    clientHeight: 300,
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  };
  const setPanning = vi.fn();
  const swallowClick = vi.fn();
  const pan = createDragPan({
    getFrame: () => frame,
    getOptions: () => options,
    setPanning,
    swallowClick,
  });
  const ev = (o: Partial<PanEvent> = {}): PanEvent => ({
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    buttons: 1,
    clientX: 200,
    clientY: 200,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...o,
  });
  return { frame, pan, setPanning, swallowClick, ev };
}

describe("createDragPan", () => {
  it("mouse drag scrolls the frame, capped at the edges", () => {
    const { frame, pan, setPanning, ev } = setup();
    pan.down(ev());
    pan.move(ev({ clientX: 170, clientY: 190 }));
    expect(frame.scrollLeft).toBe(130);
    expect(frame.scrollTop).toBe(60);
    expect(frame.setPointerCapture).toHaveBeenCalledWith(1);
    expect(setPanning).toHaveBeenLastCalledWith(true);
    pan.move(ev({ clientX: -5000, clientY: -5000 }));
    expect(frame.scrollLeft).toBe(600);
    expect(frame.scrollTop).toBe(500);
    pan.move(ev({ clientX: 5000, clientY: 5000 }));
    expect(frame.scrollLeft).toBe(0);
    expect(frame.scrollTop).toBe(0);
  });

  it("touch and pen are ignored", () => {
    for (const pointerType of ["touch", "pen"]) {
      const { frame, pan, setPanning, ev } = setup({ immediate: true });
      pan.down(ev({ pointerType }));
      pan.move(ev({ pointerType, clientX: 100 }));
      expect(frame.scrollLeft).toBe(100);
      expect(setPanning).not.toHaveBeenCalled();
      expect(pan.active).toBe(false);
    }
  });

  it("only the primary button (or the configured one) starts; a secondary pointer never does", () => {
    const a = setup();
    a.pan.down(a.ev({ button: 2 }));
    a.pan.move(a.ev({ clientX: 100 }));
    expect(a.frame.scrollLeft).toBe(100);
    const b = setup();
    b.pan.down(b.ev({ isPrimary: false }));
    b.pan.move(b.ev({ clientX: 100 }));
    expect(b.frame.scrollLeft).toBe(100);
    const c = setup({ shouldStart: (e) => e.button === 1 });
    c.pan.down(c.ev({ button: 0 }));
    c.pan.move(c.ev({ clientX: 100 }));
    expect(c.frame.scrollLeft).toBe(100);
    c.pan.down(c.ev({ button: 1, buttons: 4 }));
    c.pan.move(c.ev({ clientX: 150, buttons: 4 }));
    expect(c.frame.scrollLeft).toBe(150);
  });

  it("a short press keeps the click; a long drag swallows it", () => {
    const short = setup();
    short.pan.down(short.ev());
    short.pan.move(short.ev({ clientX: 203, clientY: 201 }));
    short.pan.up(short.ev());
    expect(short.frame.setPointerCapture).not.toHaveBeenCalled();
    expect(short.frame.scrollLeft).toBe(100);
    expect(short.swallowClick).not.toHaveBeenCalled();

    const long = setup();
    long.pan.down(long.ev());
    long.pan.move(long.ev({ clientX: 210 }));
    long.pan.up(long.ev());
    expect(long.swallowClick).toHaveBeenCalledTimes(1);
    expect(long.frame.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(long.setPanning).toHaveBeenLastCalledWith(false);
    long.pan.move(long.ev({ clientX: 300 }));
    expect(long.frame.scrollLeft).toBe(90);
  });

  it("cancel (pointercancel, lost capture, blur) ends the pan", () => {
    const { pan, setPanning, swallowClick, ev } = setup();
    pan.down(ev());
    pan.move(ev({ clientX: 150 }));
    expect(pan.active).toBe(true);
    pan.cancel();
    expect(pan.active).toBe(false);
    expect(setPanning).toHaveBeenLastCalledWith(false);
    expect(swallowClick).toHaveBeenCalledTimes(1);
  });

  it("a move with the button gone (lost up) does not scroll and clears the press", () => {
    const { frame, pan, swallowClick, ev } = setup();
    pan.down(ev());
    pan.move(ev({ clientX: 198, buttons: 0 }));
    pan.move(ev({ clientX: 100, buttons: 0 }));
    expect(frame.scrollLeft).toBe(100);
    expect(pan.active).toBe(false);
    expect(frame.setPointerCapture).not.toHaveBeenCalled();
    expect(swallowClick).not.toHaveBeenCalled();
  });

  it("a running pan whose button is gone ends without swallowing a click", () => {
    const { frame, pan, setPanning, swallowClick, ev } = setup();
    pan.down(ev());
    pan.move(ev({ clientX: 150 }));
    pan.move(ev({ clientX: 120, buttons: 0 }));
    expect(pan.active).toBe(false);
    expect(frame.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(setPanning).toHaveBeenLastCalledWith(false);
    expect(swallowClick).not.toHaveBeenCalled();
  });

  it("a second down after a lost up starts a fresh press from the new origin", () => {
    const { frame, pan, ev } = setup();
    pan.down(ev());
    pan.down(ev({ clientX: 500, clientY: 500 }));
    pan.move(ev({ clientX: 480, clientY: 500 }));
    expect(frame.scrollLeft).toBe(120);
  });

  it("immediate: starts on the press and keeps it from the frame's children", () => {
    const { frame, pan, ev } = setup({ immediate: true });
    const down = ev();
    pan.down(down);
    expect(down.preventDefault).toHaveBeenCalled();
    expect(down.stopPropagation).toHaveBeenCalled();
    expect(frame.setPointerCapture).toHaveBeenCalled();
    pan.move(ev({ clientX: 199 }));
    expect(frame.scrollLeft).toBe(101);
  });
});

describe("space tracker", () => {
  const key = (o: { key?: string; repeat?: boolean; target?: unknown } = {}) => ({
    key: " ",
    repeat: false,
    target: null as unknown,
    preventDefault: vi.fn(),
    ...o,
  });

  it("arms on Space, clears on keyup and blur, ignores repeats and other keys", () => {
    const set = vi.fn();
    const t = createSpaceTracker(set, () => false);
    t.keydown(key({ key: "a" }));
    expect(set).not.toHaveBeenCalled();
    t.keydown(key());
    expect(set).toHaveBeenLastCalledWith(true);
    set.mockClear();
    t.keydown(key({ repeat: true }));
    expect(set).not.toHaveBeenCalled();
    t.keyup({ key: " " });
    expect(set).toHaveBeenLastCalledWith(false);
    t.keydown(key());
    t.blur();
    expect(set).toHaveBeenLastCalledWith(false);
  });

  it("Space inside an input or on a button does not arm and is not prevented", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "BUTTON"]) {
      const set = vi.fn();
      const e = key({ target: { tagName } });
      createSpaceTracker(set, () => true).keydown(e);
      expect(set).not.toHaveBeenCalled();
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(spaceBelongsTo({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(spaceBelongsTo({ tagName: "DIV" })).toBe(false);
  });

  it("Space on the frame or body is kept from scrolling the page", () => {
    const e = key({ target: { tagName: "DIV" } });
    createSpaceTracker(vi.fn(), () => true).keydown(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });
});
