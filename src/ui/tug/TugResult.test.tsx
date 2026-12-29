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

  it("says no winner while checking", () => {
    const html = view({ phase: "sending" });
    expect(html).toContain("Checking the result…");
    expect(html).not.toMatch(/you won| won\.|spent/i);
    expect(html).not.toMatch(/data-tug-opponent="buffalo (win|lose)"/);
  });

  it("shows why a result did not count", () => {
    expect(view({ phase: "failed", failure: "unavailable" })).toContain(
      "We could not send the result.",
    );
    expect(view({ phase: "failed", failure: "invalid_timeline" })).toContain(
      "could not be accepted",
    );
  });

  it("turns the buttons off until ready", () => {
    const off = (ready: boolean) => view({ phase: "failed", failure: "unavailable", ready });
    expect(off(false).match(/disabled=""/g)).toHaveLength(2);
    expect(off(true)).not.toContain('disabled=""');
  });
});
