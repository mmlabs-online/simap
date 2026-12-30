import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { QuickChat } from "./quick-lines";
import { XidachHost } from "./XidachHost";
import type { Xidach } from "./useXidach";
import * as fx from "./xidach-fixtures";

// A portal does not render to a string: the panel is drawn in place.
vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  createPortal: (node: unknown) => node,
}));

const xidach = {
  sheet: { kind: "ended", reason: "cancelled" },
  chip: null,
  missed: null,
  clock: null,
  flow: {},
  play: { timedOut: null },
  close: () => {},
} as unknown as Xidach;

describe("XidachHost", () => {
  it("says the arrival at the own chair in a live region inside the dialog (GAM-16)", () => {
    const html = renderToStaticMarkup(<XidachHost xidach={xidach} arrival="You are there" />);
    const dialog = html.slice(html.indexOf("<dialog"), html.indexOf("</dialog>"));
    expect(dialog).toMatch(/<p aria-live="polite"[^>]*>You are there<\/p>/);
  });

  it("says the arrival once, inside the dialog or outside the panel", () => {
    const said = (asPanel: boolean) =>
      renderToStaticMarkup(
        <XidachHost xidach={{ ...xidach, asPanel }} arrival="You are there" />,
      ).match(/You are there/g);
    expect(said(false)).toHaveLength(1);
    expect(said(true)).toHaveLength(1);
  });

  it("renders no dialog for a panel without a place, and says that the round ended once", () => {
    const html = renderToStaticMarkup(<XidachHost xidach={{ ...xidach, asPanel: true }} />);
    expect(html).not.toContain("<dialog");
    expect(html.match(/This round was closed before anyone bet/g)).toHaveLength(1);
    expect(html).toMatch(/aria-live="polite"[^>]*>This round was closed/);
  });
});

describe("XidachHost quick lines", () => {
  const quick: QuickChat = {
    post: async () => ({ ok: true, value: {} }),
    takeToken: null,
    warm: null,
    challenge: false,
    busy: false,
  };
  const waiting = fx.viewFixture(fx.LAN.memberId, fx.recordFixture(fx.TWO_BETS));
  const play = fx.viewFixture(fx.MINH.memberId, fx.dealtFixture());
  const finished = fx.viewFixture(fx.MINH.memberId, fx.dealtFixture({ status: "finished" }));
  const bet = fx.viewFixture(fx.MINH.memberId, fx.recordFixture());
  const sheets = {
    waiting: { kind: "waiting", round: waiting },
    play: { kind: "play", round: play },
    result: { kind: "result", round: finished },
    bet: { kind: "bet", round: bet, me: { balance: 50 } },
    open: { kind: "open", me: { balance: 500 } },
    ended: { kind: "ended", reason: "cancelled" },
  };
  const render = (kind: keyof typeof sheets, over: object = {}, chat: QuickChat | null = quick) =>
    renderToStaticMarkup(
      <XidachHost
        xidach={{ ...xidach, sheet: sheets[kind], ...over } as unknown as Xidach}
        panelIn={(over as { asPanel?: boolean }).asPanel ? ({} as HTMLElement) : null}
        quick={chat}
      />,
    );
  const ROW = 'aria-label="Quick lines to the room chat"';

  it.each(["waiting", "play", "result"] as const)("has the row in %s, dialog and panel", (kind) => {
    expect(render(kind)).toContain(ROW);
    expect(render(kind, { asPanel: true })).toContain(ROW);
  });

  it.each(["bet", "open", "ended"] as const)("has no row in %s", (kind) => {
    expect(render(kind)).not.toContain(ROW);
  });

  it("has no row without a chat to post to, or in a folded panel", () => {
    expect(render("play", {}, null)).not.toContain(ROW);
    expect(render("play", { asPanel: true, folded: true })).not.toContain(ROW);
  });

  it.each(["waiting", "play", "result"] as const)("has the same live regions in %s", (kind) => {
    expect(render(kind).match(/aria-live=/g)).toHaveLength(8);
    expect(render(kind, { asPanel: true }).match(/aria-live=/g)).toHaveLength(5);
  });

  it.each([
    ["play", "Your round", "Your turn"],
    ["result", "Results", "You won 10 cookies"],
  ] as const)("keeps the dialog's name in %s", (kind, name, seen) => {
    const html = render(kind, {
      sheet: {
        kind,
        round:
          kind === "play"
            ? play
            : fx.viewFixture(
                fx.MINH.memberId,
                fx.dealtFixture({ status: "finished", mine: ["10S", "KH"] }),
              ),
      },
    });
    expect(html).toMatch(new RegExp(`<h2 id="[^"]+" class="sr-only">${name}</h2>`));
    expect(html).toContain(seen);
  });

  it("says the title of the waiting dialog once", () => {
    const html = render("waiting");
    expect(html.match(/<p aria-hidden="true"[^>]*>Waiting for the deal<\/p>/g)).toHaveLength(1);
    expect(html.match(/Waiting for the deal/g)).toHaveLength(2);
  });

  it("in the dialog the phase and one countdown are on the felt", () => {
    const at = (round: typeof play) =>
      render("play", {
        sheet: { kind: "play", round },
        clock: { serverMs: Date.parse(fx.FIXTURE_NOW), atPerf: 0 },
      });
    const drawing = fx.viewFixture(fx.MINH.memberId, fx.dealtFixture({ status: "banker" }));
    expect(at(drawing)).toContain("Banker is drawing");
    const stood = fx.viewFixture(fx.MINH.memberId, fx.dealtFixture({ ended: true }));
    expect(at(stood)).toContain("Players are drawing");
    expect(at(play).match(/role="timer"/g)).toHaveLength(1);
    expect(at(play)).toContain("32 s left");
  });
});
