import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SCENE_TET_BENCH_KEY, SCENE_TET_KEY } from "@/lib/sprites/scene";
import { sceneCopy } from "../copy/scene";
import { SceneOverlay } from "./SceneOverlay";

const rect = { left: 300, top: 20, width: 96, height: 128 };
const render = (message: { text: string; n: number } | null, key = SCENE_TET_KEY) =>
  renderToStaticMarkup(
    <SceneOverlay
      rect={rect}
      mapWidth={390}
      label={sceneCopy[key]!.label}
      message={message}
      onActivate={() => {}}
    />,
  );

describe("SceneOverlay", () => {
  it("is a labelled native button that lets the pointer through, with a status that is always there", () => {
    for (const key of [SCENE_TET_KEY, SCENE_TET_BENCH_KEY]) {
      const html = render(null, key);
      expect(html).toContain(`<button type="button" aria-label="${sceneCopy[key]!.label}"`);
      expect(html).toContain("pointer-events-none");
      expect(html).toContain('<p role="status" class="sr-only"></p>');
    }
  });

  it("shows the message inside the map and puts it in the status", () => {
    const html = render({ text: sceneCopy[SCENE_TET_KEY]!.full, n: 1 });
    expect(html).toContain("left:126px;width:260px");
    expect(html.match(/The Tết corner is full/g)).toHaveLength(2);
  });

  it("a repeated message gets a new status node, and activation calls onActivate", () => {
    const onActivate = vi.fn();
    const parts = (n: number) =>
      (
        SceneOverlay({
          rect,
          mapWidth: 390,
          label: "l",
          message: { text: "t", n },
          onActivate,
        }) as { props: { children: { props: any }[] } }
      ).props.children;
    expect(parts(2)[2]!.props.children.key).toBe("2");
    parts(1)[0]!.props.onClick();
    expect(onActivate).toHaveBeenCalledTimes(1);
  });
});
