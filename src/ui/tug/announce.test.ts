import { describe, expect, it } from "vitest";
import { TUG_MATCH_TICKS } from "@/lib/tug/rules";
import { announceTug } from "./announce";
import { CLOSED_TUG, type TugState } from "./play-flow";
import { game } from "./tug-fixtures";

const playing = (p: Parameters<typeof game>[0]): TugState => ({
  ...CLOSED_TUG,
  phase: "playing",
  game: game(p),
});

/** The texts in order, one per change. */
function said(states: TugState[]): string[] {
  const out: string[] = [];
  let last = "";
  for (const s of states) {
    const text = announceTug(s);
    if (text !== last && text) out.push(text);
    last = text;
  }
  return out;
}

describe("announcements", () => {
  it("say the countdown, Go and each warning once, and nothing per tick or for the act", () => {
    const states = [
      ...[3, 2, 1].map((countdown) => playing({ countdown })),
      ...Array.from({ length: TUG_MATCH_TICKS }, (_, tick) => playing({ tick })),
    ];
    const warnings = game().match.schedule.length;
    expect(warnings).toBeGreaterThan(1);
    // The same warning again is said again: the act between them clears the text.
    expect(said(states)).toEqual([
      "Get ready",
      "Go. 15 seconds.",
      ...Array(warnings).fill("Yank coming. Hold!"),
    ]);
  });

  it("uses the Hold to play words", () => {
    const at = game().match.schedule[0]!.warnAt;
    expect(announceTug(playing({ tick: at, mode: "hold" }))).toBe("Yank coming. Let go!");
  });

  it("says nothing while choosing or checking, and leaves the result to its focused heading", () => {
    const base: TugState = { ...CLOSED_TUG, game: game() };
    const result = {
      id: "p",
      opponent: "buffalo" as const,
      status: "won" as const,
      reward: 100,
      rewardPaid: true,
    };
    expect(announceTug({ ...base, phase: "choosing" })).toBe("");
    expect(announceTug({ ...base, phase: "sending" })).toBe("");
    expect(announceTug({ ...base, phase: "result", result })).toBe("");
    expect(announceTug({ ...base, phase: "failed", failure: "play_closed" })).toBe("");
  });

  it("says nothing while the question is up, and each network trouble once", () => {
    expect(announceTug({ ...playing({ countdown: 3 }), leaving: true })).toBe("");
    const paying: TugState = { ...CLOSED_TUG, phase: "paying" };
    const sending: TugState = { ...CLOSED_TUG, phase: "sending", game: game() };
    expect(
      said([
        paying,
        { ...paying, net: "retrying" },
        { ...paying, net: "retrying" },
        { ...paying, net: "stuck" },
        sending,
        { ...sending, net: "retrying" },
        { ...sending, net: "retrying" },
      ]),
    ).toEqual([
      "We could not confirm the start. Trying again…",
      "Try again: you pay only once.",
      "No answer yet. Trying again. Do not close or reload simap. You can close this sheet.",
    ]);
  });
});
