import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VolumeControl } from "./VolumeControl";

const html = (
  volume: number,
  view: Parameters<typeof VolumeControl>[0]["view"] = "on",
  status?: "unavailable",
) =>
  renderToStaticMarkup(
    <VolumeControl
      volume={volume}
      view={view}
      status={status}
      onVolume={() => {}}
      onToggleMute={() => {}}
    />,
  );

describe("VolumeControl", () => {
  it("is a native range 0..100 step 5 named Music volume", () => {
    const h = html(50);
    expect(h).toContain('type="range"');
    expect(h).toContain('min="0"');
    expect(h).toContain('max="100"');
    expect(h).toContain('step="5"');
    expect(h).toContain('aria-label="Music volume"');
  });
  it("aria-valuetext and visible text: Off at 0, 50% at 50", () => {
    const off = html(0);
    expect(off).toContain('aria-valuetext="Off"');
    expect(off).toContain(">Off</span>");
    const mid = html(50);
    expect(mid).toContain('aria-valuetext="50%"');
    expect(mid).toContain(">50%</span>");
  });
  it("icon shape follows the volume", () => {
    expect(html(0)).toContain(">volume_off<");
    expect(html(25)).toContain(">volume_down<");
    expect(html(75)).toContain(">volume_up<");
  });
  it("the mute button is native, carries data-music-toggle and has no aria-pressed", () => {
    const h = html(50);
    expect(h).toContain('<button type="button" data-music-toggle');
    expect(h).toContain('aria-label="Mute music"');
    expect(html(0)).toContain('aria-label="Unmute music"');
    expect(h).not.toContain("aria-pressed");
  });
  it("the hint shows only for needs-gesture; the range is not a toggle", () => {
    expect(html(50, "needs-gesture")).toContain('<p role="status"');
    expect(html(50, "needs-gesture")).toContain("Click to listen");
    expect(html(50, "on")).not.toContain("Click to listen");
    const range = html(50).match(/<input[^>]*>/)![0];
    expect(range).not.toContain("data-music-toggle");
  });
  it("has 44 px targets and native keys only", () => {
    const h = html(50);
    expect(h).toContain("min-h-11 min-w-11");
    expect(h).toContain("h-11");
    expect(h).not.toContain('role="slider"');
  });
  it("shows the unavailable title only with volume above 0", () => {
    expect(html(50, "on", "unavailable")).toContain('title="Music unavailable"');
    expect(html(0, "off", "unavailable")).not.toContain("Music unavailable");
  });
});
