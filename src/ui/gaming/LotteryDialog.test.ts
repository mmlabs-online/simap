import { describe, expect, it } from "vitest";
import { XIDACH_FOCUS } from "../xidach/XidachHost";
import { focusTarget } from "./LotteryDialog";

const body = {} as HTMLElement;
const el = (isConnected = true) => ({ isConnected }) as HTMLElement;
const doc = (there: Record<string, HTMLElement>) => ({
  body,
  querySelector: ((selector: string) => there[selector] ?? null) as Document["querySelector"],
});

describe("focusTarget", () => {
  const button = el();
  const chip = el();
  const frame = el();

  it("goes back to the element that opened the dialog while it is there", () => {
    const previous = el();
    expect(focusTarget(previous, "[x]", doc({ "[x]": button }))).toBe(previous);
    for (const gone of [el(false), body, null]) {
      expect(focusTarget(gone, "[x]", doc({ "[x]": button }))).toBe(button);
    }
  });

  it("tries the list in its own order, down to the map", () => {
    const all = {
      "[data-map-frame]": frame,
      "[data-map-xidach]": button,
      "[data-xidach-chip]": chip,
    };
    expect(focusTarget(null, XIDACH_FOCUS, doc(all))).toBe(button);
    expect(
      focusTarget(
        null,
        XIDACH_FOCUS,
        doc({ "[data-xidach-chip]": chip, "[data-map-frame]": frame }),
      ),
    ).toBe(chip);
    expect(focusTarget(null, XIDACH_FOCUS, doc({ "[data-map-frame]": frame }))).toBe(frame);
    expect(focusTarget(null, XIDACH_FOCUS, doc({}))).toBeNull();
  });
});
