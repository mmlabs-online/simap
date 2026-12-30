import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResultMark, TimerPill } from "./Felt";

describe("felt marks", () => {
  it("are three different shapes, hidden from a screen reader", () => {
    const marks = (["win", "lose", "tie"] as const).map((r) =>
      renderToStaticMarkup(<ResultMark result={r} />),
    );
    expect(new Set(marks.map((m) => / d="([^"]+)"/.exec(m)![1])).size).toBe(3);
    for (const m of marks) expect(m).toContain('aria-hidden="true"');
  });

  it("the countdown is a timer, with a clock only in the last seconds", () => {
    const calm = renderToStaticMarkup(<TimerPill seconds={32} last={false} />);
    expect(calm).toMatch(/role="timer" class="[^"]*bg-felt-pill[^"]*">32 s left</);
    expect(calm).not.toContain("schedule");
    const last = renderToStaticMarkup(<TimerPill seconds={6} last />);
    expect(last).toMatch(/role="timer" class="[^"]*bg-on-action[^"]*text-felt-alert/);
    expect(last).toContain(">schedule</span>6 s left</p>");
  });
});
