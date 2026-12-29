import { describe, expect, it, vi } from "vitest";
import type { Pictures } from "./compose";
import {
  createPictureSession,
  FLASH_MS,
  TICK_MS,
  type PictureSession,
  type Shot,
} from "./useScenePicture";

/** Timers, URLs and renders by hand, so that every order of events can be played. */
function harness(o: { reduced?: boolean } = {}) {
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const urls = new Set<string>();
  const renders: ((p: Pictures | null) => void)[] = [];
  const h = { timers, urls, renders, hidden: false, mapPlace: "a" as string | null, captures: 0 };
  let next = 0;
  const shot = (): Shot => ({
    place: h.mapPlace,
    itemName: "Góc Tết",
    names: ["Anh"],
    date: { label: "29 Dec 2026", iso: "2026-12-29" },
    // A thenable that answers when the test says so.
    render: () =>
      ({
        then: (ok: (p: Pictures | null) => void) => void renders.push(ok),
      }) as unknown as Promise<Pictures | null>,
  });
  const session: PictureSession = createPictureSession({
    setTimer: (fn, ms) => {
      timers.set(++next, { fn, ms });
      return next;
    },
    clearTimer: (t) => void timers.delete(t),
    hidden: () => h.hidden,
    reduced: () => o.reduced === true,
    capture: () => {
      h.captures += 1;
      return shot();
    },
    createUrl: () => {
      const url = `blob:${++next}`;
      urls.add(url);
      return url;
    },
    revokeUrl: (u) => {
      // A URL is released once.
      if (!urls.delete(u)) throw new Error(`released twice: ${u}`);
    },
  });
  const tick = () => {
    const [id, t] = timers.entries().next().value ?? [];
    if (id === undefined) return;
    timers.delete(id);
    t!.fn();
  };
  const answer = (ok = true) =>
    renders.shift()?.(ok ? { off: new Blob(["off"]), on: new Blob(["on"]) } : null);
  const place = (p: string | null) => {
    h.mapPlace = p;
    session.setPlace(p);
  };
  const toPreview = () => {
    session.start();
    for (let i = 0; i < 4; i++) tick();
  };
  const flow = () => session.getView().state.flow;
  return Object.assign(h, { session, tick, answer, place, toPreview, flow });
}

const ready = () => {
  const h = harness();
  h.place("a");
  h.toPreview();
  h.answer();
  return h;
};

describe("createPictureSession", () => {
  it("counts down second by second, takes the picture at the flash, then opens", () => {
    const h = harness();
    h.place("a");
    h.session.start();
    for (const step of [3, 2, 1]) {
      expect(h.flow()).toMatchObject({ kind: "countdown", step });
      expect([...h.timers.values()].map((t) => t.ms)).toEqual([TICK_MS]);
      expect(h.captures).toBe(0);
      h.tick();
    }
    expect(h.captures).toBe(1);
    expect(h.flow()).toMatchObject({ kind: "preview", flash: true });
    expect([...h.timers.values()].map((t) => t.ms)).toEqual([FLASH_MS]);
    h.tick();
    h.answer();
    expect(h.flow()).toMatchObject({ flash: false, status: "ready" });
    expect(h.urls.size).toBe(2);
    expect(h.timers.size).toBe(0);
  });

  it("has no flash and no extra timer with reduced motion", () => {
    const h = harness({ reduced: true });
    h.place("a");
    h.session.start();
    for (let i = 0; i < 3; i++) h.tick();
    expect(h.flow()).toMatchObject({ kind: "preview", flash: false });
    expect(h.timers.size).toBe(0);
  });

  it.each([
    ["Cancel", (h: ReturnType<typeof harness>) => h.session.cancel()],
    ["a hidden tab", (h: ReturnType<typeof harness>) => h.session.hide()],
    ["a lost place", (h: ReturnType<typeof harness>) => h.place(null)],
    ["another place or room", (h: ReturnType<typeof harness>) => h.place("b")],
    ["unmount", (h: ReturnType<typeof harness>) => h.session.reset()],
  ])("%s during the countdown leaves no timer and no picture", (_, act) => {
    for (const after of [0, 1, 2]) {
      const h = harness();
      h.place("a");
      h.session.start();
      for (let i = 0; i < after; i++) h.tick();
      act(h);
      expect(h.flow().kind).toBe("idle");
      expect([h.timers.size, h.captures, h.urls.size]).toEqual([0, 0, 0]);
    }
  });

  it("takes none when the tab is hidden without its event, or the map has lost the place", () => {
    const h = harness();
    h.place("a");
    h.session.start();
    h.hidden = true;
    h.tick();
    expect([h.flow().kind, h.timers.size]).toEqual(["idle", 0]);
    h.session.start();
    expect([h.flow().kind, h.timers.size]).toEqual(["idle", 0]);
    h.hidden = false;
    h.session.start();
    h.tick();
    h.tick();
    // The map already knows; the page has not been told yet.
    h.mapPlace = "b";
    h.tick();
    expect([h.flow().kind, h.timers.size, h.renders.length]).toEqual(["idle", 0, 0]);
  });

  it.each([
    ["close", (s: PictureSession) => s.close()],
    ["Retake", (s: PictureSession) => s.start()],
    ["unmount", (s: PictureSession) => s.reset()],
  ])("%s releases both URLs, and a late answer makes none", (_, act) => {
    const h = ready();
    act(h.session);
    expect(h.urls.size).toBe(0);
    expect(h.session.getView().picture).toBeNull();

    const slow = harness();
    slow.place("a");
    slow.toPreview();
    act(slow.session);
    slow.answer();
    expect(slow.urls.size).toBe(0);
    expect(slow.session.getView().picture).toBeNull();
  });

  it("tries again with the same art, and reads the map only when it has none", () => {
    const h = harness();
    h.place("a");
    h.toPreview();
    h.answer(false);
    expect(h.flow()).toMatchObject({ status: "failed" });
    h.place(null);
    h.session.retry();
    h.answer();
    expect(h.flow()).toMatchObject({ status: "ready" });
    expect(h.captures).toBe(1);
  });

  it("copies the version on screen, and ignores an answer about an older picture", async () => {
    const h = ready();
    const texts: string[] = [];
    const write = vi.fn(async (b: Blob) => {
      texts.push(await b.text());
      return "ok" as const;
    });
    await h.session.copy(write);
    expect(h.flow()).toMatchObject({ copy: "copied" });
    h.session.setNames(true);
    await h.session.copy(write);
    expect(texts).toEqual(["off", "on"]);
    let finish = (_: "failed") => {};
    const late = h.session.copy(() => new Promise((resolve) => (finish = resolve)));
    h.session.close();
    h.toPreview();
    h.answer();
    finish("failed");
    await late;
    expect(h.flow()).toMatchObject({ copy: "none" });
  });

  it("no order of events leaves a timer, a late picture or a URL behind", () => {
    type H = ReturnType<typeof harness>;
    const actions: ((h: H) => void)[] = [
      (h) => h.session.start(),
      (h) => h.session.cancel(),
      (h) => h.session.close(),
      (h) => h.session.hide(),
      (h) => h.session.retry(),
      (h) => h.session.reset(),
      (h) => h.session.setNames(true),
      (h) => h.place(null),
      (h) => h.place("a"),
      (h) => h.place("b"),
      (h) => h.tick(),
      (h) => h.answer(),
      (h) => h.answer(false),
    ];
    const bases: ((h: H) => void)[] = [
      () => {},
      (h) => h.session.start(),
      (h) => {
        h.session.start();
        for (let i = 0; i < 3; i++) h.tick();
      },
      (h) => h.toPreview(),
      (h) => {
        h.toPreview();
        h.answer();
      },
    ];
    const broken: string[] = [];
    const check = (h: H, at: string) => {
      const flow = h.flow();
      const timed = flow.kind === "countdown" || (flow.kind === "preview" && flow.flash);
      const held = h.session.getView().picture ? 2 : 0;
      if (h.timers.size !== (timed ? 1 : 0)) broken.push(`${at}: ${h.timers.size} timers`);
      if (h.urls.size !== held) broken.push(`${at}: ${h.urls.size} URLs, ${held} held`);
      if (flow.kind !== "preview" && held) broken.push(`${at}: a picture outside the preview`);
    };
    const n = actions.length;
    bases.forEach((base, b) => {
      for (let code = 0; code < n ** 4; code++) {
        const h = harness();
        h.place("a");
        base(h);
        const path = [3, 2, 1, 0].map((d) => Math.floor(code / n ** d) % n);
        for (const i of path) {
          actions[i](h);
          check(h, `base ${b} path ${path.join(",")}`);
        }
        // Then the page goes: whatever answers afterwards creates nothing.
        h.session.reset();
        while (h.renders.length > 0) h.answer();
        check(h, `base ${b} path ${path.join(",")} unmounted`);
        if (broken.length > 0) break;
      }
    });
    expect(broken.slice(0, 5)).toEqual([]);
  });
});
