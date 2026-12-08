import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MuteButton } from "./MuteButton";

const html = (view: Parameters<typeof MuteButton>[0]["view"], status?: "unavailable") =>
  renderToStaticMarkup(<MuteButton view={view} status={status} onToggle={() => {}} />);

describe("MuteButton", () => {
  it("is a native button named Music, aria-pressed false then true, with a different icon", () => {
    const off = html("off");
    const on = html("on");
    expect(off).toMatch(/^<button type="button"/);
    expect(off).toContain('aria-pressed="false"');
    expect(on).toContain('aria-pressed="true"');
    expect(off).toContain(">volume_off<");
    expect(on).toContain(">volume_up<");
    expect(off).toContain("<span>Music</span>");
    expect(on).toContain("<span>Music</span>");
  });
  it("needs-gesture shows the visible text Click to listen and aria-pressed true", () => {
    const h = html("needs-gesture");
    expect(h).toContain("<span>Click to listen</span>");
    expect(h).toContain('aria-pressed="true"');
  });
  it("carries data-music-toggle so the first-gesture listener skips it", () => {
    expect(html("needs-gesture")).toContain("data-music-toggle");
  });
  it("has a 44 px target and a title that says what a click does", () => {
    const h = html("off");
    expect(h).toContain("min-h-11");
    expect(h).toContain("min-w-11");
    expect(h).toContain("Music is off. Click to turn it on.");
    expect(html("on")).toContain("Music is on. Click to turn it off.");
    expect(html("on", "unavailable")).toContain('title="Music unavailable"');
  });
  it("a native button, so Enter and Space activate onClick (no custom key handler)", () => {
    expect(html("off")).not.toContain("onKeyDown");
    expect(html("off")).not.toContain('role="button"');
  });
});
