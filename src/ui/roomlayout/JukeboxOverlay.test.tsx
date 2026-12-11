import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DrawList } from "@/lib/sprites/placement";
import { musicCopy } from "../copy/music";
import { JukeboxOverlay } from "./JukeboxOverlay";

const list = {
  ops: [],
  bounds: { x: 0, y: 0, w: 192, h: 128 },
  seats: [],
  unknown: [],
  jukebox: { x: 48, y: 32, w: 16, h: 16 },
} satisfies DrawList;

describe("JukeboxOverlay", () => {
  it("button has a label, is a button, and the playing label differs", () => {
    const idle = renderToStaticMarkup(
      <JukeboxOverlay list={list} zoom={2} playing={false} onOpen={() => {}} />,
    );
    const on = renderToStaticMarkup(
      <JukeboxOverlay list={list} zoom={2} playing={true} onOpen={() => {}} />,
    );
    expect(idle).toContain('type="button"');
    expect(idle).toContain(`aria-label="${musicCopy.jukebox.label}"`);
    expect(on).toContain(`aria-label="${musicCopy.jukebox.playingLabel}"`);
  });

  it("click calls onOpen (Enter and Space activate a native button as a click); no jukebox renders nothing", () => {
    const onOpen = vi.fn();
    const el = JukeboxOverlay({ list, zoom: 2, playing: false, onOpen }) as {
      props: { onClick: () => void };
    };
    el.props.onClick();
    expect(onOpen).toHaveBeenCalledTimes(1);
    const { jukebox: _omit, ...none } = list;
    void _omit;
    expect(JukeboxOverlay({ list: none, zoom: 2, playing: false, onOpen })).toBeNull();
  });
});
