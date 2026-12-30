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
});
