import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TugResultAnswer } from "@/lib/tug/play";
import { CLOSED_TUG, type TugState } from "./play-flow";
import { TugResult, TugResultFooter } from "./TugResult";
import { game } from "./tug-fixtures";

const ART = { atlas: null, look: null };

/** The scene and the footer. */
const view = (p: Partial<TugState>) => {
  const state: TugState = { ...CLOSED_TUG, game: game({ tick: 100 }), ...p };
  return renderToStaticMarkup(
    <>
      <TugResult state={state} art={ART} reducedMotion={false} />
      <TugResultFooter state={state} onAgain={() => {}} onDone={() => {}} />
    </>,
  );
};
const result = (p: Partial<TugResultAnswer["play"]>) =>
  view({
    phase: "result",
    result: {
      id: "play-1",
      opponent: "buffalo",
      status: "won",
      reward: 100,
      rewardPaid: true,
      ...p,
    },
  });

describe("result view", () => {
  it("shows a paid win", () => {
    const html = result({});
    expect(html).toContain("You won! +100 cookies");
    expect(html).toContain('data-tug-opponent="buffalo lose"');
  });

  it("shows a win that pays nothing", () => {
    const html = result({ reward: 0, rewardPaid: false });
    expect(html).toContain("You won!");
    expect(html).toContain("No cookies: you already beat the buffalo this week.");
    expect(html).not.toContain("+1");
  });

  it("says that a beaten opponent pays nothing, checking and won", () => {
    const beaten = { ...game({ tick: 100 }), beaten: true };
    const won = view({
      game: beaten,
      phase: "result",
      result: {
        id: "play-1",
        opponent: "buffalo",
        status: "won",
        reward: 100,
        rewardPaid: false,
      },
    });
    for (const html of [view({ game: beaten, phase: "sending" }), won]) {
      expect(html).toContain("Pays nothing");
      expect(html).not.toContain("100 cookies");
    }
  });

  it("describes the focused heading by the line under it", () => {
    const html = result({ status: "lost", reward: 0, rewardPaid: false });
    const id = html.match(/<h3[^>]*aria-describedby="([^"]+)"/)![1];
    expect(html).toContain(`<p id="${id}"`);
    expect(result({})).not.toContain("aria-describedby");
  });

  it("shows a loss", () => {
    const html = result({ status: "lost", reward: 0, rewardPaid: false });
    expect(html).toContain("The buffalo won.");
    expect(html).toContain("50 cookies spent.");
    expect(html).toContain('data-tug-opponent="buffalo win"');
  });

  it("a decided match lays the rope flat", () => {
    for (const html of [result({}), result({ status: "lost", reward: 0, rewardPaid: false })]) {
      expect(html).toContain('d="M4,136 H148"');
      expect(html).not.toContain(" C");
    }
  });

  it("an undecided finished match keeps the rope to the paws", () => {
    const failed = view({ phase: "failed", failure: "unconfirmed" });
    expect(failed).toContain("C100,140 96,88 144,88");
    expect(view({ phase: "sending" })).toContain('d="M4,140 h14 L');
  });

  it("says no winner while checking", () => {
    const html = view({ phase: "sending" });
    expect(html).toContain("Checking the result…");
    expect(html).not.toMatch(/you won| won\.|spent/i);
    expect(html).not.toMatch(/data-tug-opponent="buffalo (win|lose)"/);
  });

  it("shows why a result did not count", () => {
    expect(view({ phase: "failed", failure: "unconfirmed" })).toContain(
      "We could not confirm the result.",
    );
    const refused = view({ phase: "failed", failure: "invalid_timeline" });
    expect(refused).toContain("could not be accepted");
    expect(refused).toContain("The fee is not returned.");
  });

  it("offers Close and no new start while the result is sent", () => {
    const first = view({ phase: "sending", ready: true });
    expect(first).toMatch(/<button[^>]*disabled=""[^>]*>Play again/);
    expect(first).toContain(">Close</button>");
    const again = view({ phase: "sending", net: "retrying", ready: true });
    expect(again).toContain("No answer yet. Trying again.");
    expect(again).toContain("Do not close or reload simap. You can close this sheet.");
    expect(again).not.toContain("Play again");
    expect(again).not.toContain('disabled=""');
  });

  it("turns the buttons off until ready", () => {
    const off = (ready: boolean) => view({ phase: "failed", failure: "unconfirmed", ready });
    expect(off(false).match(/disabled=""/g)).toHaveLength(2);
    expect(off(true)).not.toContain('disabled=""');
  });
});
