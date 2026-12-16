import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BALL_CHIP, PickBalls } from "./BallPicker";

describe("ball highlight dot", () => {
  it("the big balls carry the dot colour and no transparent dot", () => {
    const out = renderToStaticMarkup(<PickBalls pick={[1, 2, 3]} />);
    expect(out).toContain("after:bg-surface/50");
    expect(out).not.toContain("after:bg-transparent");
  });

  it("the chip carries the dot colour", () => {
    expect(BALL_CHIP).toContain("after:bg-surface/50");
    expect(BALL_CHIP).not.toContain("after:bg-transparent");
  });
});
