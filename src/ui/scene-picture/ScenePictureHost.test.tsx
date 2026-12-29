import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IDLE, type Flow } from "@/lib/scene-picture/flow";
import { scenePictureCopy as copy } from "../copy/scene-picture";
import { ScenePictureButton } from "./ScenePictureButton";
import { ScenePictureHost } from "./ScenePictureHost";
import type { Picture, ScenePicture } from "./useScenePicture";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("../roomlayout/useReducedMotion", () => ({ useReducedMotion: () => motion.reduced }));

afterEach(() => {
  motion.reduced = false;
  vi.unstubAllGlobals();
});

const image = {
  urls: { off: "blob:off", on: "blob:on" },
  itemName: "Góc Tết",
  names: ["Trần Đức Anh"],
  date: { label: "29 Dec 2026", iso: "2026-12-29" },
} as unknown as Picture;

function picture(flow: Flow, place: string | null = "a"): ScenePicture {
  return {
    view: {
      state: { ...IDLE, flow, place },
      picture: flow.kind === "preview" && flow.status === "ready" ? image : null,
    },
    counting: flow.kind === "countdown" || (flow.kind === "preview" && flow.flash),
    session: {} as ScenePicture["session"],
    copy: () => {},
    download: () => {},
    sceneCast: { current: null },
    onScenePlace: () => {},
  };
}
const preview = (o: Partial<Extract<Flow, { kind: "preview" }>> = {}): Flow => ({
  kind: "preview",
  flash: false,
  status: "ready",
  names: false,
  copy: "none",
  ...o,
});
const host = (flow: Flow, place?: string | null) =>
  renderToStaticMarkup(<ScenePictureHost picture={picture(flow, place)} />);
const countdown: Flow = { kind: "countdown", step: 2, place: "a" };

describe("ScenePictureHost", () => {
  it("has a status region before anything happens", () => {
    expect(host({ kind: "idle" })).toMatch(/^<p role="status"[^>]*><\/p>$/);
  });

  it("shows and says the countdown, then flashes", () => {
    const html = host(countdown);
    expect(html).toMatch(/role="status"[^>]*>2</);
    expect(html).toContain("data-picture-countdown");
    expect(html).toContain("popin");
    expect(host(preview({ flash: true }))).toContain("data-picture-flash");
    expect(host(preview({ flash: true }))).not.toContain("<dialog");
  });

  it("has plain digits and no flash with reduced motion", () => {
    motion.reduced = true;
    expect(host(countdown)).not.toContain("animation");
    expect(host(preview({ flash: true }))).not.toContain("data-picture-flash");
  });

  it("previews a real image with its text, the switch off and the actions", () => {
    const html = host(preview());
    expect(html).toContain('src="blob:off"');
    expect(html).toContain('alt="Picture at the Góc Tết, 29 Dec 2026"');
    expect(html).toContain(copy.showNames);
    expect(html).not.toContain("checked");
    for (const text of [copy.title, copy.download, copy.retake]) expect(html).toContain(text);
    expect(html).not.toContain(copy.retakeOff);
    expect(html).toContain("data-picture-status");
    const named = host(preview({ names: true }));
    expect(named).toContain('src="blob:on"');
    expect(named).toContain("with Trần Đức Anh");
  });

  it("offers Copy only where images can be copied", () => {
    expect(host(preview())).not.toContain(`>${copy.copy}<`);
    vi.stubGlobal("ClipboardItem", class {});
    vi.stubGlobal("navigator", { clipboard: { write: () => Promise.resolve() } });
    expect(host(preview())).toContain(`>${copy.copy}<`);
  });

  it("says why Retake is off", () => {
    const html = host(preview(), null);
    expect(html).toContain(copy.retakeOff);
    expect(html).toContain('src="blob:off"');
  });

  it("offers to try again after a failure", () => {
    const html = host(preview({ status: "failed" }));
    expect(html).toContain(copy.failed);
    expect(html).toContain(copy.tryAgain);
    expect(html).not.toContain("<img");
  });
});

describe("ScenePictureButton", () => {
  const button = (flow: Flow, place: string | null) =>
    renderToStaticMarkup(<ScenePictureButton picture={picture(flow, place)} />);

  it("is Take photo on a place, Cancel while counting, else nothing", () => {
    expect(button({ kind: "idle" }, "a")).toContain(copy.take);
    expect(button(countdown, "a")).toContain(copy.cancel);
    expect(button({ kind: "idle" }, null)).toBe("");
  });
});
