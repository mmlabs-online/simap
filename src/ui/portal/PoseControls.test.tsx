import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { portalCopy } from "../copy/portal";
import { PoseControls } from "./PoseControls";

const copy = portalCopy.profile.character;
const html = renderToStaticMarkup(
  <PoseControls pose={{ dir: "e", anim: "sit" }} onChange={() => {}} />,
);

describe("PoseControls", () => {
  it("two fieldsets with legends Pose and Facing, 4 and 3 radios, checked = current pose", () => {
    expect(html.match(/<fieldset/g)).toHaveLength(2);
    expect(html).toContain(`>${copy.poseLegend}</legend>`);
    expect(html).toContain(`>${copy.facingLegend}</legend>`);
    expect(html.match(/<input[^>]*type="radio"/g)).toHaveLength(7);
    const inputs = html.match(/<input[^>]*>/g)!;
    const checked = inputs
      .filter((i) => i.includes('checked=""'))
      .map((i) => /value="(\w+)"/.exec(i)![1]);
    expect(checked.sort()).toEqual(["e", "sit"]);
  });
  it("selected segment has the check icon and border-2; targets are 44 px", () => {
    expect(html).toContain("has-[:checked]:border-2");
    expect(html.match(/>check</g)).toHaveLength(2);
    expect(html).toContain("min-h-control");
    expect(html).toContain("flex-wrap");
  });
  it("a pose change keeps dir; a facing change keeps anim", () => {
    const onChange = vi.fn();
    const root = PoseControls({ pose: { dir: "e", anim: "sit" }, onChange }) as ReactElement<{
      children: ReactElement<{ onChange: (v: string) => void }>[];
    }>;
    const [poseCtl, facingCtl] = root.props.children;
    poseCtl.props.onChange("walk");
    expect(onChange).toHaveBeenLastCalledWith({ dir: "e", anim: "walk" });
    facingCtl.props.onChange("n");
    expect(onChange).toHaveBeenLastCalledWith({ dir: "n", anim: "sit" });
  });
});
