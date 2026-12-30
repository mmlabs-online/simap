import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Card } from "@/lib/xidach/rules";
import { dropHeldKey, playView } from "./PlayView";
import { IDLE_PLAY } from "./round-play";
import * as fx from "./xidach-fixtures";

type Fixture = Parameters<typeof fx.dealtFixture>[0];

function render(viewer: string, o: Fixture = {}, p: Partial<Parameters<typeof playView>[0]> = {}) {
  const v = playView({
    round: fx.viewFixture(viewer, fx.dealtFixture(o)),
    seconds: 32,
    play: IDLE_PLAY,
    onDraw: () => {},
    onStand: () => {},
    ...p,
  });
  return renderToStaticMarkup(
    <>
      {v.lead}
      {v.header}
      {v.body}
      {v.footer}
    </>,
  ).replaceAll("&#x27;", "'");
}
const minh = (o?: Fixture, p?: Partial<Parameters<typeof playView>[0]>) =>
  render(fx.MINH.memberId, o, p);
const lan = (o?: Fixture) => render(fx.LAN.memberId, o);
const shown = (html: string) => [...html.matchAll(/data-card="([^"]+)"/g)].map((m) => m[1]);

describe("play sheet", () => {
  it("shows the own cards, the total, the countdown and the others' numbers of cards", () => {
    const html = minh({ players: 6 });
    expect(shown(html)).toEqual(["AS", "7H"]);
    expect(html).toContain('aria-label="ace of spades"');
    expect(html).toContain("18 points");
    // The phase and the countdown are the shell's.
    expect(html).not.toContain('role="timer"');
    expect(html).toContain("If time runs out, simap draws to 16 and stands for you.");
    expect(html).toContain("(banker)");
    expect(html).toContain("5 cards");
    expect(html).not.toContain("bet ");
  });

  it("shows the bets to the banker only, who waits for the players", () => {
    const html = lan({ players: 6 });
    expect(html).toContain("Minh</span> 2 cards · bet 10");
    expect(html).toContain("You draw after the players.");
    expect(html).not.toContain("<button");
  });

  it("has the phase and buttons only for who acts", () => {
    expect(minh({ ended: true })).toContain("You stood. Waiting for the others.");
    expect(minh({ ended: true })).not.toContain("<button");
    expect(minh({ status: "banker" })).toContain("Lan is drawing.");
    expect(lan({ status: "banker" }).match(/<button/g)).toHaveLength(2);
  });

  it.each<[string, Card[], string, string]>([
    ["under 16", ["9S", "3H"], "Too low to stand. Draw until 16 or more.", "Stand"],
    ["over 21", ["9S", "7H", "KD"], '<span lang="vi">Quắc</span> (over 21). Press Stand.', "Draw"],
    [
      "five cards",
      ["2S", "3H", "4D", "5C", "AS"],
      '<span lang="vi">Ngũ linh</span>: five cards, nothing more to draw. Press Stand.',
      "Draw",
    ],
    [
      "a special hand",
      ["AS", "KH"],
      '<span lang="vi">Xì dách</span>: nothing to draw. Press Stand.',
      "Draw",
    ],
  ])("%s: the reason is visible and linked, and one button is off", (_, mine, reason, off) => {
    const html = minh({ mine });
    expect(html).toContain(reason);
    const buttons = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)];
    expect(buttons.map((b) => b[1])).toEqual(["Draw", "Stand"]);
    for (const [tag, label] of buttons) {
      expect(tag).toContain('aria-describedby="xidach-play-reason"');
      expect(tag).toContain(`aria-disabled="${label === off}"`);
      expect(tag).not.toContain(' disabled=""');
    }
  });

  it("turns both off when the time is up and while a press is on its way", () => {
    const up = minh({}, { seconds: 0 });
    expect(up).toContain("Time is up.");
    expect(up.match(/aria-disabled="true"/g)).toHaveLength(2);
    const sending = minh(
      {},
      { play: { ...IDLE_PLAY, busy: { kind: "draw", roundId: fx.FIXTURE_ROUND_ID } } },
    );
    expect(sending).toContain("Drawing…");
    expect(sending.match(/aria-disabled="true"/g)).toHaveLength(2);
  });

  it("a held Enter or Space presses neither button again", () => {
    const stopped = (key: string, repeat: boolean) => {
      let hit = false;
      dropHeldKey({ key, repeat, preventDefault: () => (hit = true) });
      return hit;
    };
    expect([stopped("Enter", true), stopped(" ", true)]).toEqual([true, true]);
    expect([stopped("Enter", false), stopped(" ", false), stopped("Tab", true)]).toEqual([
      false,
      false,
      false,
    ]);
    const { footer } = playView({
      round: fx.viewFixture(fx.MINH.memberId, fx.dealtFixture()),
      seconds: 32,
      play: IDLE_PLAY,
      onDraw: () => {},
      onStand: () => {},
    });
    // Both buttons carry it.
    const found: unknown[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      const props = (node as { props?: { onKeyDown?: unknown; children?: unknown } } | null)?.props;
      if (!props) return;
      if (props.onKeyDown) found.push(props.onKeyDown);
      walk(props.children);
    };
    walk(footer);
    expect(found).toEqual([dropHeldKey, dropHeldKey]);
  });

  it("tells of the auto play only while the own hand is still to be played", () => {
    const text = "If time runs out";
    expect(minh()).toContain(text);
    expect(lan()).toContain(text);
    expect(lan({ status: "banker" })).toContain(text);
    expect(minh({ ended: true })).not.toContain(text);
    expect(minh({ status: "banker" })).not.toContain(text);
  });

  it("shows a failure only in the round, phase and hand it was about", () => {
    const failure = {
      roundId: fx.FIXTURE_ROUND_ID,
      status: "players" as const,
      cards: 2,
      failure: "unconfirmed" as const,
    };
    const text = "We could not confirm this. Try again.";
    expect(minh({}, { play: { ...IDLE_PLAY, failure } })).toContain(text);
    expect(minh({ status: "banker" }, { play: { ...IDLE_PLAY, failure } })).not.toContain(text);
    expect(minh({ mine: ["2S", "3H", "4D"] }, { play: { ...IDLE_PLAY, failure } })).not.toContain(
      text,
    );
    const timedOut = { ...IDLE_PLAY, timedOut: fx.FIXTURE_ROUND_ID };
    expect(minh({ status: "banker" }, { play: timedOut })).toContain("Time was up.");
  });
});

describe("hidden cards", () => {
  it.each([1, 6])("with %i players only the own cards are drawn", (players) => {
    for (const status of ["players", "banker"] as const) {
      // Every face is put in the answer, as if the server had sent it: still not drawn.
      const record = fx.dealtFixture({ status, players });
      for (const [viewer, own] of [
        [fx.MINH.memberId, ["AS", "7H"]],
        [fx.LAN.memberId, fx.BANKER_CARDS],
      ] as const) {
        const view = fx.viewFixture(viewer, record);
        const leaky = {
          ...view,
          banker: { ...view.banker, cards: record.banker.cards },
          players: view.players.map((p, i) => ({ ...p, cards: record.hands[i]!.cards })),
        };
        const html = render(viewer, {}, { round: leaky });
        expect(shown(html)).toEqual(own);
        expect(html).not.toMatch(/ of (spades|hearts|diamonds|clubs)(?![^"]*")/);
        expect(html.match(/aria-label="[a-z]+ of [a-z]+"/g)).toHaveLength(own.length);
      }
    }
  });

  it("gives the banker no hint who has stood", () => {
    expect(lan({ players: 6, ended: true })).toBe(lan({ players: 6 }));
    expect(lan({ players: 6 })).not.toMatch(/stood/i);
  });

  it("puts the own cards and their value on the felt, Draw and Stand below", () => {
    const parts = (panel?: "folded") =>
      playView({
        round: fx.viewFixture(fx.MINH.memberId, fx.dealtFixture()),
        seconds: 32,
        play: IDLE_PLAY,
        panel,
        onDraw: () => {},
        onStand: () => {},
      });
    const header = renderToStaticMarkup(<>{parts().header}</>);
    expect(header).toContain('data-card="AS"');
    expect(header).toContain("18 points");
    expect(renderToStaticMarkup(<>{parts().body}</>)).not.toContain("data-card=");
    expect(renderToStaticMarkup(<>{parts().footer}</>)).toContain(">Draw</button>");
    expect(parts("folded").header).toBeNull();
    expect(parts("folded").body).toBeNull();
    expect(renderToStaticMarkup(<>{parts("folded").footer}</>)).toContain(">Stand</button>");
  });
});
