import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { QuickLines, type QuickPlace } from "./QuickLines";
import type { QuickState } from "./quick-lines";

const IDLE: QuickState = { waiting: false, locked: false, notice: null };
const html = (state: Partial<QuickState> = {}, challenge = false, place: QuickPlace = "panel") =>
  renderToStaticMarkup(
    <QuickLines
      state={{ ...IDLE, ...state }}
      challenge={challenge}
      busy={false}
      place={place}
      onPress={() => {}}
    />,
  );
const buttons = (s: string) => [...s.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)];

describe("QuickLines", () => {
  it("shows the six lines of the spec in order, as Vietnamese, in a named group", () => {
    const s = html();
    expect(buttons(s).map((m) => m[2])).toEqual([
      "Hên quá!",
      "Xui ghê!",
      "Rút nữa đi!",
      "Dằn thôi!",
      "Nhanh lên nào!",
      "Ván nữa không?",
    ]);
    for (const [, attrs] of buttons(s)) {
      expect(attrs).toContain('lang="vi"');
      expect(attrs).toContain('aria-disabled="false"');
    }
    expect(s).toContain('role="group" aria-label="Quick lines to the room chat"');
    expect(s).toContain("flex-wrap");
    expect(s).not.toContain("overflow-x");
    expect(s).toMatch(/role="status"[^>]*><span[^>]*>Say it in the room chat</);
  });

  it("locks with aria-disabled, so the focus stays", () => {
    for (const [, attrs] of buttons(html({ locked: true }))) {
      expect(attrs).toContain('aria-disabled="true"');
      expect(attrs).not.toContain(" disabled=");
    }
  });

  it("says sent, lost and refused", () => {
    expect(html({ notice: { kind: "sent", line: "Xui ghê!" } })).toContain(
      "Sent to the chat: Xui ghê!",
    );
    expect(html({ notice: { kind: "lost" } })).toContain("It may have arrived");
    expect(html({ notice: { kind: "noToken" } })).toContain("Your line was not sent.");
    expect(html({ notice: { kind: "refused", code: "too_many_messages" } })).toContain(
      "text-danger",
    );
  });

  it("reads out neither the idle caption nor, in the panel, what the message field says", () => {
    const asked = { waiting: true, locked: true };
    expect(html()).toContain('<span aria-hidden="true">Say it');
    expect(html(asked, true)).toContain('<span aria-hidden="true">Answer');
    expect(html(asked, true, "dialog")).toContain('<span aria-hidden="false">Close this');
    expect(html({ notice: { kind: "lost" } })).toContain('<span aria-hidden="false">No answer');
  });

  it("says where to answer a security check, only while a line waits", () => {
    const waiting = { waiting: true, locked: true };
    expect(html(waiting, true)).toContain("Answer the security check under the message field.");
    expect(html(waiting, true, "dialog")).toContain("Close this, then answer");
    expect(html(waiting, true, "dialogCancels")).toContain("Closing now cancels the round");
    expect(html({}, true)).not.toContain("security check");
  });

  it("is compact beside the map with a mouse, and not in either dialog", () => {
    expect(html()).toContain("pointer-fine:min-h-8!");
    expect(html({}, false, "dialog")).not.toContain("pointer-fine:");
    expect(html({}, false, "dialogCancels")).not.toContain("pointer-fine:");
  });
});
