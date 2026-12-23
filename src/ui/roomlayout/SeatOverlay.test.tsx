import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SeatBubble } from "@/lib/chat/bubbles";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { buildDrawList } from "@/lib/sprites/placement";
import type { SpriteManifest } from "@/lib/sprites/types";
import { screenEdge, screenRect } from "@/lib/sprites/zoom";
import { GAP, TAG_H, tagWidth } from "@/lib/sprites/tag-layout";
import type { SeatShape } from "@/lib/seat-sets/shape";
import { roomlayoutCopy } from "../copy/roomlayout";
import { SeatOverlay, bubbleWidth } from "./SeatOverlay";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const seat = (id: string, code: string, x: number, y: number) => ({
  id,
  code,
  sprite: "desk.single",
  x,
  y,
  rotation: 0 as const,
});
const layout: RoomLayout = {
  w: 12,
  h: 8,
  floors: [],
  fixtures: [],
  seats: [seat("c", "B2", 6, 4), seat("a", "A1", 2, 1), seat("b", "A2", 6, 1)],
};
const views: Record<string, SeatView> = {
  a: { state: "occupied", avatarSeed: "u", name: "Nguyễn Thị Ánh", look: null },
  b: { state: "mine", avatarSeed: "v", name: "Lee", look: null },
};
const render = (m: SpriteManifest = manifest, zoom = 3) =>
  renderToStaticMarkup(
    <SeatOverlay list={buildDrawList(layout, views, m)} views={views} zoom={zoom} />,
  );

describe("SeatOverlay", () => {
  it("seat map (no tags prop): the hover dot keeps the seat-state colour (BUG-033 guard)", () => {
    const buttons = [...render().matchAll(/<button[^>]*data-map-seat="([^"]*)".*?<\/button>/g)];
    const dot = (code: string) => {
      const b = buttons.find((m) => m[1] === code)![0];
      return /<span class="([^"]*)" style="background-color:(#[0-9a-f]{6})/.exec(b);
    };
    expect(dot("A1")?.[2]).toBe("#16a34a");
    expect(dot("A2")?.[2]).toBe("#14b8a6");
    expect(dot("B2")?.[2]).toBe("#8a93a3");
    for (const c of ["A1", "A2", "B2"]) expect(dot(c)?.[1]).not.toContain("ring-1");
  });
  it("at zoom 1.3 the seat button box equals screenRect (whole pixels)", () => {
    const list = buildDrawList(layout, views, manifest);
    const html = render(manifest, 1.3);
    for (const s of list.seats) {
      const r = screenRect(s, list.bounds, 1.3);
      expect(html).toContain(
        `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`,
      );
    }
  });
  it("at zoom 0.5 and 0.1 the seat button box equals screenRect", () => {
    const list = buildDrawList(layout, views, manifest);
    for (const z of [0.5, 0.1]) {
      const html = render(manifest, z);
      for (const s of list.seats) {
        const r = screenRect(s, list.bounds, z);
        expect(html).toContain(
          `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`,
        );
      }
    }
  });
  it("tag classes at 0.5 and 0.1 equal those at 2", () => {
    const tags = (z: number) =>
      [...render(manifest, z).matchAll(/<span aria-hidden="true" class="([^"]*)"/g)].map(
        // Size and style only; the edge anchoring (top/bottom, left) may differ with the seat position.
        (m) => m[1].split(" top-full")[0].split(" bottom-full")[0],
      );
    expect(tags(0.5)).toEqual(tags(2));
    expect(tags(0.1)).toEqual(tags(2));
  });
  it("one button per seat in row, column order", () => {
    const labels = [...render().matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]);
    expect(labels).toHaveLength(3);
    expect(labels.map((l) => l.split(",")[0])).toEqual(["Seat A1", "Seat A2", "Seat B2"]);
  });

  it("tag is hidden at rest and shown only by group-hover or group-focus-visible", () => {
    const tag = /<span aria-hidden="true" class="([^"]*)"/.exec(render())?.[1] ?? "";
    expect(tag.split(" ")).toEqual(
      expect.arrayContaining(["hidden", "group-hover:flex", "group-focus-visible:flex"]),
    );
    expect(tag).not.toMatch(/(^| )flex( |$)/);
    expect(render()).not.toContain("group-focus:");
  });

  it("tag is aria-hidden and not focusable", () => {
    const html = render();
    expect((html.match(/<button/g) ?? []).length).toBe(3);
    expect(html).not.toContain("tabindex");
    expect(html).toContain('<span aria-hidden="true"');
  });

  it("aria-label carries code, state and name, with Vietnamese diacritics intact", () => {
    const html = render();
    expect(html).toContain('aria-label="Seat A1, occupied, Nguyễn Thị Ánh"');
    expect(html).toContain('aria-label="Seat A2, your seat, Lee"');
    expect(html).toContain('aria-label="Seat B2, empty"');
  });

  it("button keeps a hover outline token; focus comes from the global ring", () => {
    const cls = /<button[^>]*class="([^"]*)"/.exec(render())?.[1].split(" ") ?? [];
    expect(cls).toContain("hover:outline-2");
    expect(cls).toContain("hover:outline-surface");
    expect(cls.join(" ")).not.toMatch(/focus-visible:/);
    expect(cls).not.toContain("outline-none");
  });

  it("overlay position includes the bounds offset", () => {
    const m = structuredClone(manifest);
    m.frames["desk.single.s"].anchor = [0, -48];
    // Desk A1 is at tile (2, 1). Without the overhang, bounds start at y = 0 and top = 32 * 3.
    expect(render(manifest, 3)).toContain("top:96px");
    // The desk art now starts 16 px above the room, so bounds.y = -16 and top = (32 + 16) * 3.
    const html = render(m, 3);
    expect(html).toContain("left:192px");
    expect(html).toContain("top:144px");
  });

  it("seat buttons are real buttons with data-map-seat and aria-haspopup=dialog, and no data-seat-code", () => {
    const html = render();
    expect(html).toContain('data-map-seat="A1"');
    expect((html.match(/aria-haspopup="dialog"/g) ?? []).length).toBe(3);
    expect(html).not.toContain("data-seat-code");
  });

  it("tag classes are the same at zoom 2, 3 and 4", () => {
    const classes = (zoom: number) =>
      (/<span aria-hidden="true" class="([^"]*)"/.exec(render(manifest, zoom))?.[1] ?? "")
        .split(" ")
        .filter((c) => !/^(left|right|top|bottom)/.test(c) && !/translate/.test(c))
        .sort();
    expect(classes(2)).toEqual(classes(3));
    expect(classes(3)).toEqual(classes(4));
    expect(classes(4)).toEqual(
      expect.arrayContaining(["hidden", "group-hover:flex", "group-focus-visible:flex"]),
    );
  });
});

describe("SeatOverlay presence view (D80, D77)", () => {
  const row: Record<string, SeatView> = {
    a: { state: "occupied", avatarSeed: "u", name: "Nguyễn Thị Ánh", look: null },
    b: { state: "mine", avatarSeed: "v", name: "Lee", look: null },
  };
  const renderAlways = (
    extra: Partial<Parameters<typeof SeatOverlay>[0]> = {},
    presence: Record<string, "present" | "away"> | null = { a: "away", b: "present" },
  ) =>
    renderToStaticMarkup(
      <SeatOverlay
        list={buildDrawList(layout, row, manifest)}
        views={row}
        zoom={3}
        tags="always"
        presence={presence ?? undefined}
        {...extra}
      />,
    );
  const visibleTags = (html: string) =>
    [...html.matchAll(/<span aria-hidden="true"( data-presence="[^"]*")? class="([^"]*)"/g)]
      .map((m) => m[2])
      .filter((c) => !c.includes("hidden"));

  it('vacant seat: no always-visible tag, no seat bubble, label ends "here, away from seat", no away ring', () => {
    const html = renderAlways(
      { vacant: new Set(["b"]), bubbles: { b: { text: "hello there", image: false } } },
      { a: "away", b: "present" },
    );
    expect(visibleTags(html)).toHaveLength(0);
    expect(html).not.toContain('data-presence="present"');
    expect(html).not.toContain("data-bubble");
    const button = /<button[^>]*data-map-seat="A2"[\s\S]*?<\/button>/.exec(html)![0];
    expect(button).not.toContain('data-marker="ring"');
    expect(button).toContain('aria-label="Seat A2, your seat, Lee, here, away from seat"');
  });

  it("vacant seat keeps its real seat button (data-map-seat, aria-haspopup)", () => {
    const html = renderAlways({ vacant: new Set(["b"]) }, { a: "away", b: "present" });
    expect(html).toMatch(/<button[^>]*data-map-seat="A2"[^>]*aria-haspopup="dialog"/);
    // A present seat that is not vacant keeps "here".
    expect(renderAlways({ vacant: new Set() }, { a: "away", b: "present" })).toContain(
      'aria-label="Seat A2, your seat, Lee, here"',
    );
  });

  it("PRE-10 v2: a present seat with a status renders a pill above its tag; the tag has no icon; label ends with the status", () => {
    const html = renderAlways({ statuses: { b: "in_call" } });
    const pill =
      /<span aria-hidden="true" data-status-pill="in_call"[^>]*>[\s\S]*?<\/span><\/span>/.exec(
        html,
      )![0];
    expect(pill).toContain('data-status-icon="in_call"');
    expect(pill).toContain(">in call</span>");
    expect(pill).toContain("bg-status-call");
    const top = (h: string) => Number(/top:([\d.-]+)px/.exec(h)![1]);
    const tag = /<span aria-hidden="true" data-presence="present"[^>]*>/.exec(html)![0];
    expect(top(pill) + 18).toBeLessThanOrEqual(top(tag));
    expect(tag).not.toContain("data-status-icon");
    expect(/data-presence="present"[\s\S]*?<\/span><\/span>/.exec(html)![0]).not.toContain(
      "data-status-icon",
    );
    expect(html).toContain('aria-label="Seat A2, your seat, Lee, here, In call"');
    expect(renderAlways()).not.toContain("data-status-icon");
    expect(renderAlways()).toContain('aria-label="Seat A2, your seat, Lee, here"');
  });

  it("an away or vacant seat shows no pill at the seat", () => {
    expect(renderAlways({ statuses: { a: "busy" } })).not.toContain("data-status-pill");
    expect(renderAlways({ statuses: { b: "busy" }, vacant: new Set(["b"]) })).not.toContain(
      "data-status-pill",
    );
  });

  it("pill classes are identical at zoom 0.5, 1 and 3 (fixed screen px, D80)", () => {
    const cls = (z: number) =>
      /data-status-pill="need_help"[^>]*class="([^"]*)"/.exec(
        renderAlways({ statuses: { b: "need_help" }, zoom: z }),
      )![1];
    expect(cls(0.5)).toBe(cls(1));
    expect(cls(1)).toBe(cls(3));
  });

  it("a seated bubble with room above sits above the tag block (does not cross the tag or pill)", () => {
    const html = renderAlways({
      statuses: { b: "busy" },
      bubbles: { b: { text: "hello", image: false } },
    });
    const num = (re: RegExp) => Number(re.exec(html)![1]);
    const pillTop = num(/data-status-pill="busy"[^>]*style="left:[\d.-]+px;top:([\d.-]+)px/);
    const bubbleTop = num(/data-bubble=""[^>]*style="left:[\d.-]+px;top:([\d.-]+)px/);
    // The bubble is translated up by its own height from `top`, so `top` is its bottom edge.
    expect(bubbleTop).toBeLessThanOrEqual(pillTop);
  });

  it("emote obstacles include neighbours' pills", () => {
    const html = renderAlways(
      {
        statuses: { a: "need_help", b: "chill" },
        emotes: { b: { emote: "wave" as const, seq: 1, startedAt: 0 } },
      },
      { a: "present", b: "present" },
    );
    expect(html).toContain('data-status-pill="need_help"');
    expect(html).toContain('data-status-pill="chill"');
  });

  it("always mode renders at zoom 0.1 without throwing (3 px seats)", () => {
    expect(() => renderAlways({ zoom: 0.1 })).not.toThrow();
  });

  it("default mode (no tags prop): no always-visible tag, no open tag (D50)", () => {
    const html = render();
    expect(visibleTags(html)).toEqual([]);
    expect(html).not.toContain("data-open-tag");
    expect(html).not.toContain("data-presence");
  });

  it("always mode: only a present seat gets an always-visible tag (BUG-018)", () => {
    const html = renderAlways();
    expect(visibleTags(html)).toHaveLength(1);
    expect(html).toMatch(/data-presence="present"[^>]*>(?:(?!<\/span><\/span>).)*Lee/);
    expect(html).not.toContain('data-presence="away"');
    // The away member's name occurs only in its hidden hover/focus tag.
    const name = html.replace(/aria-label="[^"]*"/g, "").match(/Nguyễn Thị Ánh/g) ?? [];
    const inHover = [
      ...html.matchAll(
        /<span aria-hidden="true" class="[^"]*group-hover:flex[^"]*"[^>]*>(?:(?!<\/button>).)*?Nguyễn Thị Ánh/g,
      ),
    ];
    expect(name.length).toBe(inHover.length);
    expect(name.length).toBe(1);
  });

  it("always mode: an away seat's hover/focus tag carries the ring and the Away word (BUG-018)", () => {
    const html = renderAlways();
    const hovers = [
      ...html.matchAll(
        /<span aria-hidden="true" class="[^"]*group-hover:flex[^"]*"[^>]*>.*?<\/button>/g,
      ),
    ].map((m) => m[0]);
    const awayHover = hovers.find((h) => h.includes("Nguyễn Thị Ánh"))!;
    const presentHover = hovers.find((h) => h.includes("Lee"))!;
    expect(awayHover).toContain('data-marker="ring"');
    expect(awayHover).toContain("data-away-cue");
    expect(awayHover).toContain(roomlayoutCopy.presence.away);
    expect(presentHover).not.toContain('data-marker="ring"');
    expect(presentHover).not.toContain("data-away-cue");
    expect(html).toContain('aria-label="Seat A1, occupied, Nguyễn Thị Ánh, away"');
  });

  it("always mode: hover dot follows presence — away grey, present green even on your own seat (BUG-033)", () => {
    const hovers = [
      ...renderAlways().matchAll(
        /<span aria-hidden="true" class="[^"]*group-hover:flex[^"]*"[^>]*>.*?<\/button>/g,
      ),
    ].map((m) => m[0]);
    const dot = (name: string) =>
      /background-color:(#[0-9a-f]{6})/.exec(hovers.find((h) => h.includes(name))!)?.[1];
    expect(dot("Nguyễn Thị Ánh")).toBe("#8a93a3");
    expect(dot("Lee")).toBe("#16a34a");
    expect(dot("B2")).toBe("#8a93a3");
  });

  it("always mode: one visible tag per present seat, aria-hidden and pointer-events-none; away and empty seats keep only the hover tag", () => {
    const html = renderAlways();
    const tags = visibleTags(html);
    expect(tags).toHaveLength(1);
    for (const c of tags) expect(c).toContain("pointer-events-none");
    expect((html.match(/<span aria-hidden="true"/g) ?? []).length).toBe(4);
    expect(html).toContain("Nguyễn Thị Ánh");
  });

  it("always mode: the present tag has the filled dot and the dark style; no away tag exists; labels end here/away", () => {
    const html = renderAlways();
    expect(html).not.toContain('data-presence="away"');
    expect(html).not.toContain("bg-tile");
    expect(html).toMatch(/data-presence="present"[^>]*><span data-marker="dot"/);
    expect(html).toContain('aria-label="Seat A1, occupied, Nguyễn Thị Ánh, away"');
    expect(html).toContain('aria-label="Seat A2, your seat, Lee, here"');
    expect(html).toContain('aria-label="Seat B2, empty"');
  });

  it("always mode: the hover and focus tag holds the code and the full name without truncate", () => {
    const hover = [
      ...renderAlways().matchAll(
        /<span aria-hidden="true" class="([^"]*)"[^>]*>(.*?)<\/span><\/button>/g,
      ),
    ];
    expect(hover.length).toBe(3);
    for (const m of hover) {
      expect(m[1]).toContain("group-hover:flex");
      expect(m[1]).not.toContain("max-w-40");
      expect(m[0]).not.toContain("truncate");
    }
  });

  it("open tags: one real button per open seat, a sibling of the seat buttons, disabled while busy", () => {
    const html = renderAlways({ openTags: ["c"], onOpenTag: () => {} });
    expect(html).toMatch(/<button[^>]*data-open-tag="B2"[^>]*aria-label="Move here, seat B2"/);
    expect((html.match(/<button/g) ?? []).length).toBe(4);
    expect(html).not.toMatch(/<button(?:(?!<\/button>)[\s\S])*<button/);
    expect(html).not.toMatch(/data-open-tag="B2"[^>]*disabled=""/);
    expect(renderAlways({ openTags: ["c"], openTagsBusy: true })).toMatch(
      /data-open-tag="B2"[^>]*disabled=""/,
    );
  });

  it("name tags and the open tag use tokens only", () => {
    const html = renderAlways({ openTags: ["c"], onOpenTag: () => {} });
    for (const bad of ["rgba(", "text-white", "emerald", "teal", "opacity-60"]) {
      expect(html, bad).not.toContain(bad);
    }
    const present =
      /data-presence="present" class="([^"]*)"[^>]*><span data-marker="dot" class="([^"]*)" style="([^"]*)"/.exec(
        html,
      );
    expect(present?.[1]).toContain("bg-text-primary");
    expect(present?.[1]).toContain("text-surface");
    expect(present?.[2]).not.toContain("bg-current");
    expect(present?.[3]).toContain("background-color:#16a34a");
    const open =
      /<button[^>]*data-open-tag="B2"[^>]*class="([^"]*)"|<button[^>]*class="([^"]*)"[^>]*data-open-tag="B2"/.exec(
        html,
      );
    const cls = open?.[1] ?? open?.[2] ?? "";
    for (const c of ["bg-pixel-primary", "before:h-control", "disabled:opacity-50"]) {
      expect(cls, c).toContain(c);
    }
  });

  it("before the first presence answer no always-visible tag is drawn (unknown is not present)", () => {
    const html = renderAlways({}, null);
    expect(html).not.toContain("data-presence");
    expect(html).not.toContain('data-marker="dot"');
    expect(html).not.toContain('data-marker="ring"');
    expect(visibleTags(html)).toHaveLength(0);
    expect(html).toContain("Nguyễn Thị Ánh");
  });

  describe("bubbles", () => {
    const renderB = (zoom: number, bubbles: Record<string, string | SeatBubble>) =>
      renderToStaticMarkup(
        <SeatOverlay
          list={buildDrawList(layout, views, manifest)}
          views={views}
          zoom={zoom}
          tags="always"
          bubbles={Object.fromEntries(
            Object.entries(bubbles).map(([k, v]) => [
              k,
              typeof v === "string" ? { text: v, image: false } : v,
            ]),
          )}
        />,
      );
    // The outer bubble span up to its text; the class and inline style sit on the opening tag.
    const bubbleOf = (html: string) =>
      /<span[^>]*data-bubble=""[\s\S]*?data-bubble-text=""[^>]*>[^<]*<\/span>/.exec(html)?.[0];

    it("is aria-hidden and non-interactive", () => {
      const b = bubbleOf(renderB(2, { a: "Xin chào" }));
      expect(b).toContain('aria-hidden="true"');
      expect(b).toContain("pointer-events-none");
      expect(b).toContain("Xin chào");
      expect(b).not.toContain("tabindex");
    });
    it("an image bubble shows the pixel icon and Image, no <img>", () => {
      const html = renderB(2, { a: { text: "", image: true } });
      const b = /<span[^>]*data-bubble=""[\s\S]*?data-bubble-text=""[\s\S]*?<\/span><\/span>/.exec(
        html,
      )![0];
      expect(b).toContain("<svg");
      expect(b).toContain("data-bubble-icon");
      expect(b).toContain("Image");
      expect(b).not.toContain("<img");
      expect(bubbleWidth("", true)).toBeGreaterThan(bubbleWidth("Image"));
    });
    it("position follows zoom, class (font size) does not", () => {
      const at = (z: number) => bubbleOf(renderB(z, { b: "hi" }))!;
      const cls = (h: string) => /class="([^"]*)"/.exec(h)![1].replace(" -translate-y-full", "");
      expect(cls(at(0.5))).toBe(cls(at(2)));
      expect(/left:([\d.]+)px/.exec(at(0.5))![1]).not.toBe(/left:([\d.]+)px/.exec(at(2))![1]);
    });
    it("stays inside the area near edges", () => {
      const html = renderB(2, { a: "x".repeat(40) });
      const left = Number(/left:([\d.-]+)px/.exec(bubbleOf(html)!)![1]);
      expect(left).toBeGreaterThanOrEqual(0);
    });
    it("uses only motion-safe animation classes", () => {
      const cls = /class="([^"]*)"/.exec(bubbleOf(renderB(2, { a: "hi" }))!)![1].split(" ");
      expect(cls.filter((c) => /animate|transition/.test(c))).toEqual([
        "motion-safe:transition-opacity",
      ]);
    });
    it("draws a thought cloud with a two-circle tail toward the character (D101)", () => {
      const b = bubbleOf(renderB(2, { a: "hi" }))!;
      expect(b).toContain('vector-effect="non-scaling-stroke"');
      expect(b).toContain('stroke="var(--color-text-primary)"');
      const html = renderB(2, { a: "hi" });
      expect(html.match(/rounded-full border-2 border-text-primary bg-surface/g)).toHaveLength(2);
    });
    it("shows none without bubbles or for a seat without one", () => {
      expect(renderB(2, {})).not.toContain("data-bubble");
      expect(render()).not.toContain("data-bubble");
    });
  });
});

describe("SeatOverlay devices-here marker (D107)", () => {
  const chair = { ...seat("k", "C1", 3, 3), sprite: "chair.office" };
  const lay: RoomLayout = { ...layout, seats: [chair, seat("a", "A1", 6, 1)] };
  const draw = (devices: Record<string, { type: string }[]>, zoom = 2, onSelect?: () => void) =>
    renderToStaticMarkup(
      <SeatOverlay
        list={buildDrawList(lay, {}, manifest, devices, undefined, {
          shapes: { k: { mode: "chair", deskKey: null, chairKey: "chair.office" } },
        })}
        views={{}}
        zoom={zoom}
        onSelect={onSelect}
      />,
    );

  it("one aria-hidden marker with a glyph and text inside the chair-only button; label ends with devices here", () => {
    for (const zoom of [0.5, 2]) {
      const html = draw({ k: [{ type: "Laptop" }], a: [{ type: "Laptop" }] }, zoom);
      expect(html.match(/data-devices-here/g)).toHaveLength(1);
      expect(html).toMatch(
        /data-devices-here="" class="[^"]*"><svg[^>]*>.*<\/svg><span>Devices here<\/span>/,
      );
      expect(html).toContain('aria-label="Seat C1, empty, devices here"');
      expect(html).toContain('aria-label="Seat A1, empty"');
    }
  });

  it("no marker without devices; the 1x1 chair-only box is still a real button", () => {
    const html = draw({});
    expect(html).not.toContain("data-devices-here");
    expect(html).toContain('data-map-seat="C1"');
    expect(html).toContain("<button");
  });
});

describe("SeatOverlay presence per seat shape (D107)", () => {
  const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
  const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
  const NAME = "Lee";
  const one = (sprite: string, shape?: SeatShape, crowd = 0) => {
    const l: RoomLayout = {
      w: 16,
      h: 10,
      floors: [],
      fixtures: [],
      seats: [
        ...Array.from({ length: crowd }, (_, i) => ({
          id: `e${i}`,
          code: `E${i}`,
          sprite: "desk.single",
          x: 1 + i,
          y: 4,
          rotation: 0 as const,
        })),
        { id: "s", code: "A1", sprite, x: 6, y: 4, rotation: 0 as const },
      ],
    };
    const v: Record<string, SeatView> = {
      s: { state: "occupied", avatarSeed: "u", name: NAME, look: null },
      ...Object.fromEntries(
        Array.from({ length: crowd }, (_, i) => [
          `e${i}`,
          { state: "occupied", avatarSeed: `u${i}`, name: NAME, look: null } as SeatView,
        ]),
      ),
    };
    const list = buildDrawList(l, v, manifest, {}, undefined, {
      shapes: shape ? { s: shape } : undefined,
    });
    return (zoom: number, presence: "present" | "away", extra: { openTags?: string[] } = {}) =>
      renderToStaticMarkup(
        <SeatOverlay
          list={list}
          views={v}
          zoom={zoom}
          tags="always"
          presence={{
            s: presence,
            ...Object.fromEntries(Object.keys(v).map((k) => [k, presence])),
          }}
          {...extra}
        />,
      );
  };

  it("desk-only away: no visible tag; the Away cue appears only in the hover tag; present has no cue", () => {
    const away = one("desk.single", DESK)(3, "away");
    expect(away).not.toContain("data-presence");
    expect(away).toMatch(/group-hover:flex[^"]*"[^>]*>(?:(?!<\/button>).)*data-away-cue/);
    expect(away.match(/data-away-cue/g)).toHaveLength(1);
    expect(one("desk.single", DESK)(3, "present")).not.toContain("data-away-cue");
  });

  const tagStyles = (html: string) =>
    [...html.matchAll(/data-presence="[^"]*" class="[^"]*" style="([^"]*)"/g)].map((m) => ({
      left: Number(/left:(-?\d+)(?:px)?/.exec(m[1])![1]),
      top: Number(/top:(-?\d+)(?:px)?/.exec(m[1])![1]),
      width: Number(/width:(\d+)(?:px)?/.exec(m[1])![1]),
      height: Number(/height:(\d+)(?:px)?/.exec(m[1])![1]),
    }));

  it("always mode: crowded room at zoom 0.1 renders a text tag per present seat and no dot", () => {
    const html = one("desk.single", DESK, 8)(0.1, "present");
    const tags = tagStyles(html);
    expect(tags).toHaveLength(9);
    for (const t of tags) expect(t.height).toBe(TAG_H);
    // Each seat has the visible tag and the hover/focus tag, both holding the name.
    expect(html.match(new RegExp(`>${NAME}<`, "g"))).toHaveLength(18);
    expect(html).not.toContain("data-away-cue");
    expect(html).not.toContain('data-marker="away"');
  });

  it("always mode: tag anchor follows zoom (screenEdge of spotX/headY) at 0.5, 1 and 3", () => {
    const l: RoomLayout = {
      w: 16,
      h: 10,
      floors: [],
      fixtures: [],
      seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 6, y: 5, rotation: 0 as const }],
    };
    const v: Record<string, SeatView> = {
      s: { state: "occupied", avatarSeed: "u", name: NAME, look: null },
    };
    const list = buildDrawList(l, v, manifest, {});
    const seat = list.seats[0];
    for (const z of [0.5, 1, 3]) {
      const html = renderToStaticMarkup(
        <SeatOverlay list={list} views={v} zoom={z} tags="always" presence={{ s: "present" }} />,
      );
      const [t] = tagStyles(html);
      const ay = screenEdge(seat.headY, list.bounds.y, z);
      expect(
        Math.abs(t.left + t.width / 2 - screenEdge(seat.spotX, list.bounds.x, z)),
      ).toBeLessThanOrEqual(1);
      expect(t.top).toBe(Math.max(0, ay - GAP - TAG_H));
    }
  });

  it("desk-only, chair-only and Standard away seats draw no visible tag", () => {
    for (const html of [
      one("desk.single", DESK)(3, "away"),
      one("chair.office", CHAIR)(3, "away"),
      one("desk.single")(3, "away"),
    ]) {
      expect(tagStyles(html)).toEqual([]);
      expect(html).toContain('data-marker="ring"');
      expect(html).toContain("data-away-cue");
      expect(html).not.toContain(`width:${tagWidth(NAME).width}px`);
    }
  });

  it("open tag is centred on the desk (desk-only) and on the 1x1 chair tile (chair-only)", () => {
    for (const [sprite, shape] of [
      ["desk.single", DESK],
      ["chair.office", CHAIR],
    ] as const) {
      const html = one(sprite, shape)(3, "present", { openTags: ["s"] });
      const box = (attr: string) => {
        const m = html.match(
          new RegExp(
            `${attr}[^>]*style="left:([\\d.]+)px;top:([\\d.]+)px;width:([\\d.]+)px;height:([\\d.]+)px`,
          ),
        )!;
        const [l, t, w, h] = m.slice(1).map(Number);
        return { cx: l + w / 2, cy: t + h / 2 };
      };
      const seatBox = box('data-map-seat="A1"');
      const open = box("data-open-tag");
      expect(Math.abs(open.cx - seatBox.cx)).toBeLessThanOrEqual(1);
      expect(Math.abs(open.cy - seatBox.cy)).toBeLessThanOrEqual(1);
    }
  });
  describe("emotes", () => {
    const renderE = (
      emotes: Record<string, { emote: "wave" | "heart"; seq: number; startedAt: number }>,
    ) =>
      renderToStaticMarkup(
        <SeatOverlay
          list={buildDrawList(layout, views, manifest)}
          views={views}
          zoom={3}
          tags="always"
          presence={{ a: "present", b: "present" }}
          emotes={emotes}
        />,
      );

    it("draws an emote badge (role img, name with member and emote) for a present seat; none for a vacant seat", () => {
      const html = renderE({
        a: { emote: "heart", seq: 1, startedAt: 0 },
        c: { emote: "wave", seq: 2, startedAt: 0 },
      });
      expect(html.match(/data-emote="/g)).toHaveLength(1);
      expect(html).toContain('role="img"');
      expect(html).toContain('aria-label="Nguyễn Thị Ánh: Heart"');
      expect(html).toContain("emote-pop");
      expect(html).not.toContain('aria-label="Unnamed: Wave"');
    });

    it("sits below the name tags (z-[5] against z-10) and takes no pointer", () => {
      const html = renderE({ b: { emote: "wave", seq: 1, startedAt: 0 } });
      const badge = /<span[^>]*data-emote="wave"[^>]*>/.exec(html)![0];
      expect(badge).toContain("z-[5]");
      expect(badge).toContain("pointer-events-none");
    });

    it("no badge without emotes", () => {
      expect(renderE({})).not.toContain("data-emote");
    });
  });

  describe("confetti", () => {
    const renderC = (
      confetti: Record<string, { drawId: string }>,
      tags: "always" | "hover" = "always",
    ) =>
      renderToStaticMarkup(
        <SeatOverlay
          list={buildDrawList(layout, views, manifest)}
          views={views}
          zoom={3}
          tags={tags}
          presence={{ a: "present", b: "present" }}
          confetti={confetti}
        />,
      );

    it("one burst at the seat with an entry, none for other seats or without always tags", () => {
      const html = renderC({ a: { drawId: "d1" }, c: { drawId: "d1" } });
      expect(html.match(/data-confetti="/g)).toHaveLength(1);
      expect(html).toContain('data-confetti="d1:a"');
      expect(html).toContain("pointer-events-none");
      expect(renderC({ a: { drawId: "d1" } }, "hover")).not.toContain("data-confetti");
    });
  });
});

describe("SeatOverlay obstacles (GAM-11)", () => {
  const list = buildDrawList(layout, views, manifest);
  const html = (obstacles?: { x: number; y: number; w: number; h: number }[]) =>
    renderToStaticMarkup(
      <SeatOverlay
        list={list}
        views={views}
        zoom={3}
        tags="always"
        presence={{ a: "present" }}
        obstacles={obstacles}
      />,
    );
  const tag = (markup: string) =>
    /data-presence="present"[^>]*style="left:([\d.]+)px;top:([\d.]+)px/.exec(markup)!.slice(1, 3);

  it("a tag moves off an obstacle; the same markup without one", () => {
    const plain = html();
    expect(html([])).toBe(plain);
    const [x, y] = tag(plain).map(Number) as [number, number];
    const moved = tag(html([{ x, y, w: 1, h: TAG_H }]));
    expect(moved).not.toEqual(tag(plain));
  });
});
