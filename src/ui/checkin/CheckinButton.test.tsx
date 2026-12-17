import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ButtonAction } from "@/lib/checkin-popup";
import { CheckinButton } from "./CheckinButton";

const render = (action: ButtonAction, busy = false, errorCode: string | null = null) =>
  renderToStaticMarkup(
    <CheckinButton action={action} busy={busy} errorCode={errorCode} onPress={() => {}} />,
  );

describe("CheckinButton", () => {
  it("checkin -> Check in, checkout -> Check out, retry -> Try again; pointer-events-auto, pixel variant", () => {
    expect(render({ kind: "checkin", roomId: "r" })).toContain(">Check in<");
    expect(render({ kind: "checkout" })).toContain(">Check out<");
    const html = render({ kind: "retry" });
    expect(html).toContain(">Try again<");
    expect(html).toContain("pointer-events-auto");
    expect(html).not.toContain("px-card");
    expect(html).toContain('data-variant="pixel"');
  });
  it("CB1: move shows the visible text Move here", () => {
    expect(render({ kind: "move", roomId: "r", name: "Phòng A" })).toContain(">Move here<");
  });
  it("CB2: move has the accessible name 'Move here: <name>'", () => {
    expect(render({ kind: "move", roomId: "r", name: "Phòng A" })).toContain(
      'aria-label="Move here: Phòng A"',
    );
    expect(render({ kind: "checkout" })).not.toContain("aria-label");
  });
  it("error text is a role=alert with the API message", () => {
    const html = render({ kind: "checkout" }, false, "unavailable");
    expect(html).toContain('role="alert"');
    expect(html).toContain("text-danger");
    expect(html).toContain("text-label");
  });
  it("hidden renders nothing; busy -> disabled + aria-busy", () => {
    expect(render({ kind: "hidden" })).toBe("");
    const html = render({ kind: "checkout" }, true);
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
  });
  it("Check out slot never renders Back to my seat", () => {
    for (const action of [
      { kind: "checkout" },
      { kind: "retry" },
      { kind: "checkin", roomId: "r" },
    ] as ButtonAction[]) {
      expect(render(action)).not.toContain("Back to my seat");
    }
  });
});
