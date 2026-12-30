import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IDLE_PLAY } from "./round-play";
import { playView } from "./PlayView";
import { waitingView } from "./WaitingView";
import { XidachPanel } from "./XidachPanel";
import * as fx from "./xidach-fixtures";

type Props = Partial<Parameters<typeof XidachPanel>[0]>;
const render = (p: Props = {}) =>
  renderToStaticMarkup(
    <XidachPanel
      heading="Your turn"
      tone="table"
      seconds={32}
      folded={false}
      onFold={() => {}}
      onClose={() => {}}
      closeCancels={false}
      onInside={() => {}}
      body={<p>body-marker</p>}
      footer={<p>footer-marker</p>}
      {...p}
    />,
  );
const play = (o: Parameters<typeof fx.dealtFixture>[0], folded: boolean) => {
  const parts = playView({
    round: fx.viewFixture(fx.MINH.memberId, fx.dealtFixture(o)),
    seconds: 32,
    play: IDLE_PLAY,
    panel: folded ? "folded" : "open",
    onDraw: () => {},
    onStand: () => {},
  });
  return render({ folded, header: parts.header, body: parts.body, footer: parts.footer });
};

describe("XidachPanel", () => {
  it("is a named region that is no dialog and takes no focus by itself", () => {
    const html = render();
    expect(html).toMatch(/^<section tabindex="-1" aria-label="Your xì dách round"/);
    expect(html).not.toContain("<dialog");
    expect(html.toLowerCase()).not.toContain("autofocus");
  });

  it("says whether it is folded, and offers no fold where there is none", () => {
    expect(render()).toMatch(/aria-label="Fold the panel"[^>]*aria-expanded="true"/);
    expect(render({ folded: true })).toMatch(
      /aria-label="Unfold the panel"[^>]*aria-expanded="false"/,
    );
    expect(render({ folded: null })).not.toContain("aria-expanded");
  });

  it("names X after the cancel only when it cancels", () => {
    expect(render()).toContain('aria-label="Close"');
    expect(render({ closeCancels: true })).toContain('aria-label="Cancel round and close"');
  });

  it("open: one countdown, in the header", () => {
    const html = play({}, false);
    expect(html.match(/role="timer"/g)).toHaveLength(1);
    expect(html).not.toContain("Players are drawing");
    expect(html).toContain('data-card="AS"');
  });

  it("folded: the countdown, and Draw and Stand only on the turn", () => {
    const acting = play({}, true);
    expect(acting.match(/role="timer"/g)).toHaveLength(1);
    expect(acting).toContain(">Draw</button>");
    expect(acting).toContain(">Stand</button>");
    expect(acting).not.toContain("data-card=");
    const stood = play({ ended: true }, true);
    expect(stood).not.toContain(">Draw</button>");
    expect(stood).not.toContain("You stood");
  });

  it("folded: the reason for a button that is off stays linked, unseen", () => {
    expect(play({ mine: ["9S", "3H"] }, true)).toMatch(
      /id="xidach-play-reason" class="sr-only">Too low to stand/,
    );
  });

  it("folded waiting: the failure and what closing does, with one countdown", () => {
    const parts = waitingView({
      round: fx.viewFixture(fx.LAN.memberId),
      seconds: 42,
      busy: null,
      failure: { ok: false, code: "unavailable", status: 503, retryAfterS: 1 },
      closeCancels: true,
      panel: "folded",
      onDeal: () => {},
      onCancel: () => {},
    });
    const html = render({ folded: true, seconds: 42, body: parts.body, footer: parts.footer });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Closing this or leaving the page cancels the round.");
    expect(html).not.toContain("Deal now");
    expect(html.match(/role="timer"/g)).toHaveLength(1);
  });

  it("last seconds pill: white with a clock, else dark; no felt, the plain header", () => {
    expect(render({ last: true })).toMatch(/role="timer" class="[^"]*bg-on-action/);
    expect(render({ last: true })).toContain(">schedule</span>");
    expect(render()).toMatch(/role="timer" class="[^"]*bg-felt-pill/);
    expect(render()).not.toContain(">schedule</span>");
    const plain = render({ tone: null });
    expect(plain).not.toContain("felt");
    expect(plain).toMatch(
      /<h2 class="min-w-20 flex-1 text-label font-semibold text-text-primary">/,
    );
    expect(plain).toMatch(/role="timer" class="flex-none text-label/);
  });

  it("with a lead the heading is unseen; folded there is no header", () => {
    expect(render({ lead: <b>tape</b> })).toContain('<h2 class="sr-only">Your turn</h2>');
    expect(render({ header: <b>mine</b> })).toContain("<b>mine</b>");
    expect(render({ header: <b>mine</b>, folded: true })).not.toContain("<b>mine</b>");
  });
});
