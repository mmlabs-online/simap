import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { roomlayoutCopy } from "../copy/roomlayout";
import { RoomMap, RoomMapStatus, type PresenceMapProps } from "./RoomMap";
import { FollowTags } from "./FollowTags";
import { XidachNames } from "./XidachNames";
import { WalkLayer } from "./WalkLayer";
import { atLobby } from "@/lib/sprites/move";
import { XIDACH_CHAIRS } from "@/lib/sprites/xidach";
import { chairTags, chairTagSlots } from "@/lib/xidach/name-places";
import { zoomLevels } from "@/lib/sprites/zoom";
import { tintStyle } from "@/lib/sprites/time-tint";
import { ZoomStepper } from "./ZoomControl";
import { MoveCue } from "./MoveCue";
import { MoveMarker } from "./MoveMarker";
import { buildDrawList } from "@/lib/sprites/placement";
import { layoutTags } from "@/lib/sprites/tag-layout";
import { xidachPlaces } from "@/lib/sprites/xidach-board";
import { KIOSK_KEY } from "@/lib/sprites/kiosk";
import { JUKEBOX_KEY } from "@/lib/sprites/jukebox";
import { walkGrid } from "@/lib/sprites/walk-path";
import type { RoomLayout } from "@/lib/sprites/layout";
import { lotteryState } from "@/ui/gaming/lottery-fixtures";
import { roundViewFor } from "@/lib/xidach/view";
import { dealtFixture, FIXTURE_NOW, roomStateFixture } from "../xidach/xidach-fixtures";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";

const loaded = vi.hoisted(() => ({ on: false }));
/** The motions of the others and of the viewer, which a server render never gets from the stores. */
const sitting = vi.hoisted(() => ({
  motions: null as ReadonlyMap<string, unknown> | null,
  own: null as unknown,
}));
vi.mock("./ownMove", async (importOriginal) => {
  const m = await importOriginal<typeof import("./ownMove")>();
  return {
    ...m,
    useOwnMove: (...args: Parameters<typeof m.useOwnMove>) => {
      const real = m.useOwnMove(...args);
      const motion = sitting.own as typeof real.snap.motion;
      return motion ? { ...real, snap: { ...real.snap, motion } } : real;
    },
  };
});
vi.mock("./remoteMove", async (importOriginal) => {
  const m = await importOriginal<typeof import("./remoteMove")>();
  return {
    ...m,
    useRemoteMoves: () => {
      const real = m.useRemoteMoves();
      return { ...real, motions: (sitting.motions as typeof real.motions) ?? real.motions };
    },
  };
});
vi.mock("./XidachNames", async (importOriginal) => {
  const m = await importOriginal<typeof import("./XidachNames")>();
  return { ...m, XidachNames: vi.fn(m.XidachNames) };
});
vi.mock("./WalkLayer", async (importOriginal) => {
  const m = await importOriginal<typeof import("./WalkLayer")>();
  return { ...m, WalkLayer: vi.fn(m.WalkLayer) };
});
vi.mock("./FollowTags", async (importOriginal) => {
  const m = await importOriginal<typeof import("./FollowTags")>();
  return { ...m, FollowTags: vi.fn(m.FollowTags) };
});
// The sheet store needs the signed-in provider; these tests draw the base atlas.
vi.mock("./useWornSheets", () => ({ useWornSheets: (base: unknown) => base }));
vi.mock("./useAtlas", () => ({
  useAtlas: () => ({
    atlas: loaded.on
      ? {
          manifest: JSON.parse(
            readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
          ),
          image: {},
        }
      : null,
    failed: false,
    setFailed: () => {},
  }),
}));
vi.mock("@/lib/sprites/placement", async (importOriginal) => {
  const m = await importOriginal<typeof import("@/lib/sprites/placement")>();
  return { ...m, buildDrawList: vi.fn(m.buildDrawList) };
});
vi.mock("@/lib/sprites/tag-layout", async (importOriginal) => {
  const m = await importOriginal<typeof import("@/lib/sprites/tag-layout")>();
  return { ...m, layoutTags: vi.fn(m.layoutTags) };
});
vi.mock("@/lib/sprites/xidach-board", async (importOriginal) => {
  const m = await importOriginal<typeof import("@/lib/sprites/xidach-board")>();
  return { ...m, xidachPlaces: vi.fn(m.xidachPlaces) };
});
vi.mock("@/lib/sprites/walk-path", async (importOriginal) => {
  const m = await importOriginal<typeof import("@/lib/sprites/walk-path")>();
  return { ...m, walkGrid: vi.fn(m.walkGrid) };
});

describe("RoomMap", () => {
  it("first render shows loading", () => {
    const html = renderToStaticMarkup(
      <RoomMap
        layout={{ w: 1, h: 1, floors: [], seats: [], fixtures: [] }}
        seatViews={{}}
        zoom={2}
      />,
    );
    expect(html).toContain(roomlayoutCopy.loading);
    expect(html).not.toContain("<canvas");
  });

  it("error view shows the copy with role=alert", () => {
    const html = renderToStaticMarkup(<RoomMapStatus status="error" />);
    expect(html).toContain('role="alert"');
    expect(html).toContain(roomlayoutCopy.error);
  });

  it("tooLarge status shows its copy with role=alert", () => {
    const html = renderToStaticMarkup(<RoomMapStatus status="tooLarge" />);
    expect(html).toContain('role="alert"');
    expect(html).toContain(roomlayoutCopy.tooLarge);
  });

  it("status views use the divider token (no raw red border)", () => {
    for (const status of ["loading", "error", "tooLarge"] as const) {
      const html = renderToStaticMarkup(<RoomMapStatus status={status} />);
      expect(html).toContain("border-divider");
      expect(html).not.toContain("red-500");
    }
  });
});

describe("ZoomStepper", () => {
  const ALL = zoomLevels();
  const html = (zoom: number, allowed: number[]) =>
    renderToStaticMarkup(<ZoomStepper zoom={zoom} onZoom={() => {}} allowed={allowed} />);
  it("is a group labelled Zoom with Zoom out / Zoom in buttons and the one-decimal level", () => {
    const h = html(1, ALL);
    expect(h).toContain(`role="group" aria-label="${roomlayoutCopy.zoomLabel}"`);
    expect(h).toContain(`aria-label="${roomlayoutCopy.zoomOut}"`);
    expect(h).toContain(`aria-label="${roomlayoutCopy.zoomIn}"`);
    expect(h).toContain(">x1.0<");
    expect(html(1.3, ALL)).toContain(">x1.3<");
  });
  it("allowed from 0.4: minus disabled at 0.4, label x0.4, plus enabled", () => {
    const h = html(0.4, zoomLevels(0.4));
    expect(h).toContain(">x0.4<");
    const b = h.match(/<button[^>]*>/g) ?? [];
    expect(b[0]).toContain('disabled=""');
    expect(b[1]).not.toContain('disabled=""');
  });
  it("minus is disabled at 1.0, plus at the last allowed (2.3), both enabled in between", () => {
    const cap = ALL.slice(0, 14);
    const low = html(1, cap).match(/<button[^>]*>/g) ?? [];
    expect(low[0]).toContain('disabled=""');
    expect(low[1]).not.toContain('disabled=""');
    const high = html(2.3, cap).match(/<button[^>]*>/g) ?? [];
    expect(high[0]).not.toContain('disabled=""');
    expect(high[1]).toContain('disabled=""');
    const mid = html(1.5, cap).match(/<button[^>]*>/g) ?? [];
    expect(mid[0]).not.toContain('disabled=""');
    expect(mid[1]).not.toContain('disabled=""');
  });
});

describe("RoomMap seat shapes", () => {
  it("seatShapes reaches buildDrawList and walkGrid", () => {
    loaded.on = true;
    const seatShapes: Record<string, SeatShapeRef> = {
      s: { mode: "desk", deskKey: "desk.single", chairKey: null, setId: null },
    };
    renderToStaticMarkup(
      <RoomMap
        layout={{
          w: 8,
          h: 6,
          floors: [],
          fixtures: [],
          seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 3, y: 2, rotation: 0 }],
        }}
        seatViews={{}}
        zoom={1}
        seatShapes={seatShapes}
        presenceView={{
          roomId: "r",
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
        }}
      />,
    );
    expect(vi.mocked(walkGrid).mock.calls.at(-1)?.[2]).toBe(seatShapes);
    expect(vi.mocked(buildDrawList).mock.calls.at(-1)?.[5]?.shapes).toBe(seatShapes);
  });
});

describe("RoomMap pets (GAME-042)", () => {
  const layout: RoomLayout = {
    w: 8,
    h: 6,
    floors: [],
    fixtures: [],
    seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 3, y: 2, rotation: 0 }],
  };
  const view = (pet?: string) => ({
    s: { state: "occupied" as const, avatarSeed: "m1", name: "Lan", look: null, pet },
  });
  const presenceView = {
    roomId: "r",
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
  };
  const render = (withPresence: boolean, pet?: string) => {
    loaded.on = true;
    return renderToStaticMarkup(
      <RoomMap
        layout={layout}
        seatViews={view(pet)}
        zoom={1}
        {...(withPresence ? { presenceView } : {})}
      />,
    );
  };

  it("the pet layer is rendered before the seat overlay (a seat button wins on overlap), canvas stays inert", () => {
    const html = render(true, "pet.cat");
    const pet = html.indexOf("data-pet-seat");
    const seat = html.indexOf("data-map-seat");
    expect(pet).toBeGreaterThan(-1);
    expect(seat).toBeGreaterThan(pet);
    expect(html).toMatch(/<button[^>]*data-pet-seat="s"[^>]*aria-label="Lan&#x27;s pet"/);
    expect(html).toMatch(/<canvas aria-hidden="true"/);
  });

  it("no pet layer without presenceView, and none for a seat without a pet", () => {
    expect(render(false, "pet.cat")).not.toContain("data-pet-seat");
    expect(render(true)).not.toContain("data-pet-seat");
  });
});

describe("RoomMap lobby characters (PRE-16)", () => {
  const layout: RoomLayout = {
    w: 8,
    h: 6,
    floors: [],
    fixtures: [{ id: "d", sprite: "door", x: 0, y: 0, rotation: 0 }],
    seats: [],
  };
  const lobby = [
    { memberId: "m1", name: "Nguyễn Thị Hằng", who: { seed: "m1", look: null }, status: null },
    { memberId: "m2", name: "Trần Đức Anh", who: { seed: "m2", look: null }, status: null },
  ];
  const presenceView = {
    roomId: "L",
    presence: {},
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
    lobby,
  };
  const render = (items?: never[]) => {
    loaded.on = true;
    return renderToStaticMarkup(
      <RoomMap layout={layout} seatViews={{}} zoom={1} items={items} presenceView={presenceView} />,
    );
  };

  it("RMT1 a follow tag per lobby member once the catalog items are given; none before", () => {
    const html = render([]);
    expect(html).toContain('data-follow-tag="m1"');
    expect(html).toContain('data-follow-tag="m2"');
    expect(html).toContain("Nguyễn Thị Hằng");
    expect(render(undefined)).not.toContain("data-follow-tag");
  });

  it("gives the walk layer a lobby wave under the member id, and no other emote (SIM-249)", () => {
    loaded.on = true;
    vi.mocked(WalkLayer).mockClear();
    const emote = (e: "wave" | "heart") => ({ emote: e, seq: 1, startedAt: Date.now() });
    renderToStaticMarkup(
      <RoomMap
        layout={layout}
        seatViews={{}}
        zoom={1}
        items={[]}
        presenceView={{
          ...presenceView,
          lobby: [
            { ...lobby[0]!, emote: emote("wave") },
            { ...lobby[1]!, emote: emote("heart") },
          ],
          // A walk keeps the overlay layer mounted.
          positions: { m2: { x: 1, y: 1, sit: false } },
        }}
      />,
    );
    const waves = vi.mocked(WalkLayer).mock.calls.at(-1)![0].waves!;
    expect([...waves.keys()]).toEqual(["m1"]);
  });
});

describe("RoomMap jukebox", () => {
  const base = {
    layout: {
      w: 8,
      h: 6,
      floors: [],
      seats: [],
      fixtures: [{ id: "j", sprite: "jukebox", x: 2, y: 2, rotation: 0 as const }],
    },
    seatViews: {},
    zoom: 1 as const,
  };
  const view = {
    roomId: "r",
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
  };

  it("the jukebox button renders only with presenceView.jukebox", () => {
    loaded.on = true;
    const without = renderToStaticMarkup(<RoomMap {...base} presenceView={view} />);
    const withJb = renderToStaticMarkup(
      <RoomMap
        {...base}
        presenceView={{ ...view, jukebox: { playing: false, onOpen: () => {} } }}
      />,
    );
    expect(without).not.toContain("data-map-jukebox");
    expect(withJb).toContain("data-map-jukebox");
    expect(renderToStaticMarkup(<RoomMap {...base} />)).not.toContain("data-map-jukebox");
  });
});

describe("RoomMap kiosk", () => {
  const base = {
    layout: {
      w: 8,
      h: 6,
      floors: [],
      seats: [],
      fixtures: [{ id: "k", sprite: "kiosk.lottery", x: 2, y: 2, rotation: 0 as const }],
    },
    seatViews: {},
    zoom: 1 as const,
  };
  const view = {
    roomId: "r",
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
  };

  it("the kiosk button renders only with presenceView.kiosk", () => {
    loaded.on = true;
    const without = renderToStaticMarkup(<RoomMap {...base} presenceView={view} />);
    const withKiosk = renderToStaticMarkup(
      <RoomMap {...base} presenceView={{ ...view, kiosk: { onOpen: () => {} } }} />,
    );
    expect(without).not.toContain("data-map-kiosk");
    expect(withKiosk).toContain("data-map-kiosk");
    expect(renderToStaticMarkup(<RoomMap {...base} />)).not.toContain("data-map-kiosk");
  });

  it("kiosk.buy passes through to data-map-kiosk-buy; absent without it", () => {
    loaded.on = true;
    const kiosk = { onOpen: () => {} };
    const without = renderToStaticMarkup(<RoomMap {...base} presenceView={{ ...view, kiosk }} />);
    const withBuy = renderToStaticMarkup(
      <RoomMap
        {...base}
        presenceView={{ ...view, kiosk: { ...kiosk, buy: { onBuy: () => {}, lifted: false } } }}
      />,
    );
    expect(without).not.toContain("data-map-kiosk-buy");
    expect(withBuy).toContain("data-map-kiosk-buy");
  });
});

describe("RoomMap kiosk display", () => {
  const layout = {
    w: 8,
    h: 6,
    floors: [],
    seats: [],
    fixtures: [{ id: "k", sprite: "kiosk.lottery", x: 2, y: 2, rotation: 0 as const }],
  };
  const view = { roomId: "r", openTags: [], onOpenTag: () => {}, busy: false, focusSeat: null };
  const display = {
    state: lotteryState(),
    clock: { serverMs: Date.parse("2026-12-15T08:50:00Z"), atPerf: 0 },
    moment: null,
  };
  const render = (presenceView?: PresenceMapProps) =>
    renderToStaticMarkup(
      <RoomMap layout={layout} seatViews={{}} zoom={1} presenceView={presenceView} />,
    );

  it("renders only with presenceView.kiosk.display; none without a presenceView", () => {
    loaded.on = true;
    expect(render({ ...view, kiosk: { onOpen: () => {}, display } })).toContain(
      "data-kiosk-display",
    );
    expect(render({ ...view, kiosk: { onOpen: () => {} } })).not.toContain("data-kiosk-display");
    expect(render({ ...view, kiosk: { onOpen: () => {}, display: null } })).not.toContain(
      "data-kiosk-display",
    );
    expect(render()).not.toContain("data-kiosk-display");
  });
});

describe("RoomMap tint", () => {
  const props = {
    layout: { w: 1, h: 1, floors: [], seats: [], fixtures: [] },
    seatViews: {},
    zoom: 1,
  };
  const render = async (over: { reduced?: boolean; band?: string | null } = {}) => {
    vi.resetModules();
    vi.doMock("./useAtlas", () => ({
      useAtlas: () => ({
        atlas: { manifest: { tile: 32, frames: {}, layers: [] }, image: {} },
        failed: false,
        setFailed: () => {},
      }),
    }));
    vi.doMock("./useReducedMotion", () => ({ useReducedMotion: () => over.reduced ?? false }));
    vi.doMock("./useTimeTint", () => ({
      useTimeTint: () => (over.band === undefined ? "evening" : over.band),
    }));
    const { RoomMap: Mapped } = await import("./RoomMap");
    const presenceView = {
      roomId: "r",
      presence: {},
      focusSeat: null,
      openTags: [],
      onOpenTag: () => {},
      busy: false,
    };
    return (withPresence: boolean) =>
      renderToStaticMarkup(
        (<Mapped {...props} {...(withPresence ? { presenceView } : {})} />) as never,
      );
  };

  afterEach(() => {
    vi.doUnmock("./useAtlas");
    vi.doUnmock("./useReducedMotion");
    vi.doUnmock("./useTimeTint");
  });

  it("tint layer sits before the seat overlay in DOM order", async () => {
    const html = (await render())(false);
    const canvas = html.indexOf("<canvas");
    const tint = html.indexOf("data-time-tint");
    expect(canvas).toBeGreaterThan(-1);
    expect(tint).toBeGreaterThan(canvas);
    expect(html).toContain("pointer-events-none");
    expect(html).toContain(`background-color:${tintStyle("evening")}`);
  });

  it("tint renders under prefers-reduced-motion", async () => {
    const html = (await render({ reduced: true, band: "night" }))(false);
    expect(html).toContain('data-time-tint="night"');
    expect(html).toContain(tintStyle("night"));
  });

  it("tint shows on room page and presence view", async () => {
    const r = await render({ band: "morning" });
    expect(r(false)).toContain('data-time-tint="morning"');
    expect(r(true)).toContain('data-time-tint="morning"');
  });

  it("scroll region is isolate in every placement", async () => {
    const html = (await render())(false);
    expect(
      /role="region"[^>]*class="[^"]*\bisolate\b/.test(html) ||
        /class="[^"]*\bisolate\b[^"]*"[^>]*role="region"/.test(html),
    ).toBe(true);
  });

  it("no tint before hydration (null band)", async () => {
    expect((await render({ band: null }))(false)).not.toContain("data-time-tint");
  });

  it("the move cue has text and a glyph, not colour alone, and takes no pointer events", () => {
    const html = renderToStaticMarkup(
      <MoveCue rect={{ left: 0, top: 0, width: 32, height: 32 }} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("Can&#x27;t reach");
    expect(html).toContain("<path");
    expect(html).toContain("pointer-events-none");
  });

  it("the click-move marker is decorative, takes no pointer events and animates only by CSS", () => {
    const html = renderToStaticMarkup(
      <MoveMarker rect={{ left: 10, top: 20, width: 32, height: 32 }} />,
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("move-marker-ring");
    expect(html).not.toContain('role="status"');
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    // The animation sits behind the reduced-motion query.
    const motion = css.slice(css.indexOf("@keyframes move-marker-ring") - 200);
    expect(motion).toMatch(
      /prefers-reduced-motion: no-preference\)\s*\{\s*@keyframes move-marker-ring/,
    );
  });
});

describe("winner confetti CSS", () => {
  it("the burst animation sits behind the no-preference query; the particles are hidden otherwise", () => {
    const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: no-preference\)\s*\{\s*@keyframes confetti-burst/);
    expect(css).toMatch(/\.confetti-p\s*\{\s*display: none;/);
  });
});

describe("RoomMap export button", () => {
  const layout: RoomLayout = {
    w: 8,
    h: 6,
    floors: [],
    fixtures: [],
    seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 3, y: 2, rotation: 0 }],
  };
  const html = (exportName?: string) =>
    renderToStaticMarkup(
      <RoomMap layout={layout} seatViews={{}} zoom={1} exportName={exportName} />,
    );
  it("map actions render next to Capture in the export row", () => {
    loaded.on = true;
    const h = renderToStaticMarkup(
      <RoomMap
        layout={layout}
        seatViews={{}}
        zoom={1}
        exportName="A-101"
        mapActions={<button type="button">Back to my seat</button>}
      />,
    );
    expect(h).toMatch(
      /<div class="[^"]*flex-wrap[^"]*"><button[^>]*>Capture<\/button><button[^>]*>Back to my seat<\/button>/,
    );
    expect(h).not.toContain("Export PNG");
  });
  it("without mapActions the row holds only Capture", () => {
    loaded.on = true;
    expect(html("A-101")).toMatch(/>Capture<\/button><\/div>/);
  });
  it("map actions are absent without exportName and while the atlas loads", () => {
    const withActions = (exportName?: string) =>
      renderToStaticMarkup(
        <RoomMap
          layout={layout}
          seatViews={{}}
          zoom={1}
          exportName={exportName}
          mapActions={<button type="button">Back to my seat</button>}
        />,
      );
    loaded.on = true;
    expect(withActions()).not.toContain("Back to my seat");
    loaded.on = false;
    expect(withActions("A-101")).not.toContain("Back to my seat");
    loaded.on = true;
  });
  it("is a labelled button when exportName is set", () => {
    loaded.on = true;
    const h = html("A-101");
    expect(h).toMatch(
      new RegExp(`<button[^>]*type="button"[^>]*>${roomlayoutCopy.capture}</button>`),
    );
    expect(h).not.toContain('role="alert"');
  });
  it("is absent without exportName and while the atlas loads", () => {
    loaded.on = true;
    expect(html()).not.toContain(roomlayoutCopy.capture);
    loaded.on = false;
    expect(html("A-101")).not.toContain(roomlayoutCopy.capture);
    loaded.on = true;
  });
});

describe("RoomMap remote positions (GAME-032)", () => {
  it("without `move`, remote positions render the map for a viewer who cannot steer", () => {
    loaded.on = true;
    const html = renderToStaticMarkup(
      <RoomMap
        layout={{
          w: 8,
          h: 6,
          floors: [],
          fixtures: [],
          seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 3, y: 2, rotation: 0 }],
        }}
        seatViews={{}}
        zoom={1}
        presenceView={{
          roomId: "r",
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          positions: { "m-s": { x: 1, y: 1, sit: false } },
        }}
      />,
    );
    expect(html).toContain("<canvas");
    expect(html).not.toContain('role="alert"');
  });
});

describe("RoomMap top right slot", () => {
  const base = {
    layout: { w: 4, h: 3, floors: [], seats: [], fixtures: [] },
    seatViews: {},
    zoom: 1 as const,
    topRight: <button type="button">Music</button>,
  };

  it("renders above the map below lg and top-right over it from lg, apart from the zoom stepper", () => {
    loaded.on = true;
    const html = renderToStaticMarkup(
      <RoomMap {...base} onZoom={() => {}} zoomPlacement="corner" />,
    );
    expect(html).toContain("data-map-top-right");
    expect(html).toMatch(
      /class="order-first mb-2 [^"]*lg:absolute lg:top-3 lg:right-5 [^"]*"[^>]*><button[^>]*>Music/,
    );
    expect(html).toContain("absolute bottom-3 left-3");
  });

  it("without onZoom it still gets a relative wrapper; without topRight the markup has no slot", () => {
    loaded.on = true;
    const html = renderToStaticMarkup(<RoomMap {...base} />);
    expect(html).toContain('class="relative"><div role="region"');
    expect(html).not.toContain("absolute bottom-3 left-3");
    const none = renderToStaticMarkup(<RoomMap {...base} topRight={undefined} />);
    expect(none).not.toContain("data-map-top-right");
    expect(none).not.toContain('class="relative"><div role="region"');
  });
});

describe("RoomMap bottomRight and cover slots (D211)", () => {
  const base = {
    layout: { w: 4, h: 3, floors: [], seats: [], fixtures: [] },
    seatViews: {},
    zoom: 1 as const,
  };

  it("bottomRight sits at the bottom-right, the stepper stays bottom-left", () => {
    loaded.on = true;
    const html = renderToStaticMarkup(
      <RoomMap
        {...base}
        onZoom={() => {}}
        zoomPlacement="corner"
        bottomRight={<button type="button">Bulb</button>}
      />,
    );
    expect(html).toMatch(/class="absolute bottom-3 right-3 z-30"><button[^>]*>Bulb/);
    expect(html).toContain("absolute bottom-3 left-3");
    expect(html).not.toContain("inert");
  });

  it("cover fills the map box above it and makes the map inert; the wrapper exists with only these props", () => {
    loaded.on = true;
    const html = renderToStaticMarkup(<RoomMap {...base} cover={<p>Cover</p>} />);
    expect(html).toContain('class="absolute inset-0 z-20"><p>Cover</p>');
    expect(html).toMatch(/class="relative"><div role="region"[^>]* inert=""/);
    const none = renderToStaticMarkup(<RoomMap {...base} />);
    expect(none).not.toContain("absolute inset-0");
  });

  it("while covered, topRight rises to z-30 and the corner stepper is not rendered", () => {
    loaded.on = true;
    const props = { ...base, onZoom: () => {}, zoomPlacement: "corner" as const };
    const covered = renderToStaticMarkup(
      <RoomMap {...props} cover={<p>Cover</p>} topRight={<button type="button">Mute</button>} />,
    );
    expect(covered).toContain("absolute top-3 right-5 z-30 ");
    expect(covered).toContain("Mute");
    expect(covered).not.toContain("absolute bottom-3 left-3");
    const open = renderToStaticMarkup(
      <RoomMap {...props} topRight={<button type="button">Mute</button>} />,
    );
    expect(open).toContain("lg:absolute lg:top-3 lg:right-5 lg:z-10 ");
    expect(open).toContain("absolute bottom-3 left-3");
  });
});

describe("RoomMap pet arena (GAM-09)", () => {
  const base = {
    layout: {
      w: 8,
      h: 6,
      floors: [],
      seats: [],
      fixtures: [{ id: "a", sprite: "arena.pet", x: 2, y: 2, rotation: 0 as const }],
    },
    seatViews: {},
    zoom: 1 as const,
  };
  const view = { roomId: "r", openTags: [], onOpenTag: () => {}, busy: false, focusSeat: null };

  it("the arena button renders only with presenceView.arena", () => {
    loaded.on = true;
    const without = renderToStaticMarkup(<RoomMap {...base} presenceView={view} />);
    const withArena = renderToStaticMarkup(
      <RoomMap
        {...base}
        presenceView={{ ...view, arena: { button: "battle", onPress: () => {} } }}
      />,
    );
    expect(without).not.toContain("data-map-arena");
    expect(withArena).toContain("data-map-arena");
    expect(renderToStaticMarkup(<RoomMap {...base} />)).not.toContain("data-map-arena");
  });
});

describe("RoomMap pet battle (GAM-11)", () => {
  const desk = (id: string, code: string, x: number) => ({
    id,
    code,
    sprite: "desk.single",
    x,
    y: 8,
    rotation: 0 as const,
  });
  const view = (memberId: string, name: string) => ({
    state: "occupied" as const,
    avatarSeed: memberId,
    name,
    look: null,
    pet: "pet.shiba",
  });
  const layout: RoomLayout = {
    w: 10,
    h: 10,
    floors: [],
    seats: [desk("s1", "A1", 0), desk("s2", "A2", 4), desk("s3", "A3", 7)],
    fixtures: [{ id: "a", sprite: "arena.pet", x: 3, y: 4, rotation: 0 }],
  };
  const seatViews = {
    s1: view("m-lan", "Lan"),
    s2: view("m-minh", "Minh"),
    s3: view("m-ha", "Ha"),
  };
  const fighter = (memberId: string, name: string) => ({
    memberId,
    name,
    pet: { key: "pet.shiba", name: "Shiba" },
    hp: 3,
  });
  const future = new Date(Date.now() + 3_600_000).toISOString();
  const battle = {
    id: "b",
    roomId: "r",
    status: "running" as const,
    you: "spectator" as const,
    stake: null,
    challenger: fighter("m-lan", "Lan"),
    opponent: fighter("m-minh", "Minh"),
    expiresAt: null,
    round: { no: 1, opensAt: future, deadlineAt: future },
    past: [],
    result: null,
  };
  const snapshot = (arena: boolean) => ({
    state: { serverNow: new Date().toISOString(), arena, enabled: true, battle },
    clock: { serverMs: Date.now(), atPerf: performance.now() },
  });
  const html = (snap?: ReturnType<typeof snapshot>, shown = layout) => {
    loaded.on = true;
    return renderToStaticMarkup(
      <RoomMap
        layout={shown}
        seatViews={seatViews}
        zoom={1}
        presenceView={{
          roomId: "r",
          presence: { s1: "present", s2: "present", s3: "present" },
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          arena: { button: null, onPress: () => {}, snapshot: snap },
        }}
      />,
    );
  };
  const hearts = (markup: string) =>
    [...markup.matchAll(/data-pet-seat="([^"]*)"/g)].map((m) => m[1]);

  it("no heart button for the two fighters; others keep theirs", () => {
    const markup = html(snapshot(true));
    expect(hearts(markup)).toEqual(["s3"]);
    expect(markup).toContain('data-arena-board="match"');
  });

  it("hearts for both fighters during a match, none for an open challenge", () => {
    const pills = (markup: string) =>
      [...markup.matchAll(/data-arena-hearts="([^"]*)"/g)].map((m) => m[1]);
    expect(pills(html(snapshot(true)))).toEqual(["challenger", "opponent"]);
    const open = snapshot(true);
    const challenge = {
      ...battle,
      status: "open" as const,
      stake: 10,
      opponent: null,
      expiresAt: future,
      round: null,
    };
    const markup = html({ ...open, state: { ...open.state, battle: challenge as never } });
    expect(markup).toContain('data-arena-board="open"');
    expect(pills(markup)).toEqual([]);
  });

  it("a round just resolved keeps the old hearts until its hit", () => {
    const now = Date.now();
    const moves = { challenger: "attack" as const, opponent: "special" as const };
    const resolved = {
      ...battle,
      opponent: { ...battle.opponent, hp: 2 },
      round: { no: 2, opensAt: new Date(now + 2000).toISOString(), deadlineAt: future },
      past: [
        {
          no: 1,
          moves,
          damage: { challenger: 0, opponent: 1 },
          resolvedAt: new Date(now).toISOString(),
        },
      ],
    };
    const base = snapshot(true);
    const markup = html({ ...base, state: { ...base.state, battle: resolved as never } });
    const filled = markup
      .split("data-arena-hearts=")
      .slice(1)
      .map((pill) => (pill.split("</div>")[0]!.match(/class="i f /g) ?? []).length);
    expect(filled).toEqual([3, 3]);
  });

  it("arena removed: buttons back, no board", () => {
    for (const markup of [
      html(snapshot(false)),
      html(snapshot(true), { ...layout, fixtures: [] }),
    ]) {
      expect(hearts(markup)).toEqual(["s1", "s2", "s3"]);
      expect(markup).not.toContain("data-arena-board");
    }
  });

  it("no change without a snapshot", () => {
    const markup = html();
    expect(hearts(markup)).toEqual(["s1", "s2", "s3"]);
    expect(markup).not.toContain("data-arena-board");
  });
});

describe("RoomMap xì dách (GAM-16)", () => {
  const layout: RoomLayout = {
    w: 12,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [
      { id: "t", sprite: "table.xidach", x: 4, y: 3, rotation: 0 },
      { id: "a", sprite: "arena.pet", x: 8, y: 3, rotation: 0 },
    ],
  };
  const read = (roomId: string) => ({
    roomId,
    readNo: 1,
    clock: { serverMs: Date.parse(FIXTURE_NOW), atPerf: performance.now() },
    state: {
      ...roomStateFixture,
      round: roundViewFor("nobody", dealtFixture({ players: 6 }), Date.parse(FIXTURE_NOW)),
    },
  });
  const view = (xidach?: PresenceMapProps["xidach"]): PresenceMapProps => ({
    roomId: "r",
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
    // A walk keeps the overlay layer mounted.
    lobby: [{ memberId: "m", name: "M", status: null, who: { seed: "m", look: null } }],
    positions: { m: { x: 1, y: 1, sit: false } },
    arena: { button: "battle", onPress: () => {} },
    xidach,
  });
  const html = (xidach?: PresenceMapProps["xidach"], map = layout) => {
    loaded.on = true;
    return renderToStaticMarkup(
      <RoomMap layout={map} seatViews={{}} items={[]} zoom={2} presenceView={view(xidach)} />,
    );
  };
  const xidach = (button: "open" | "join" | null, roomId = "r") => ({
    button,
    onPress: () => {},
    snapshot: read(roomId),
  });
  afterEach(() => {
    loaded.on = false;
  });

  it("draws nothing without the prop, without a table or for another room's read", () => {
    for (const out of [
      html(),
      html(xidach("join"), { ...layout, fixtures: layout.fixtures.slice(1) }),
      html(xidach(null, "other")),
    ]) {
      expect(out).not.toContain("data-map-xidach-cards");
      expect(out).not.toContain("data-map-xidach-board");
      expect(out).not.toContain('data-map-xidach=""');
    }
  });

  it("puts the cards right after the room canvas, with the label and the arena beside", () => {
    const out = html(xidach(null));
    expect(out).toMatch(/<\/canvas><canvas[^>]+data-map-xidach-cards/);
    expect(out).toContain('data-map-xidach-board="players"');
    expect(out).toContain("data-map-xidach-state");
    expect(out).toContain("data-map-arena");
    expect(out).not.toContain('data-map-xidach=""');
  });

  const setLayout: RoomLayout = {
    ...layout,
    fixtures: [{ id: "t", sprite: "table.xidach.large", x: 2, y: 1, rotation: 0 }],
  };

  it("on the 7 x 5 set the cards canvas covers the table top, with the names on the map", () => {
    const out = html(xidach(null), setLayout);
    const style = /<canvas[^>]*data-map-xidach-cards=""[^>]*style="([^"]*)"/.exec(out)![1]!;
    expect(style).toContain("width:320px");
    expect(style).toContain("height:224px");
    expect(out.match(/data-map-xidach-name=/g)).toHaveLength(7);
    expect(html(xidach(null))).not.toContain("data-map-xidach-name");
  });

  it("on the 7 x 5 set tags are kept off seven card places, not off the whole set", () => {
    loaded.on = true;
    vi.mocked(layoutTags).mockClear();
    const seated: RoomLayout = {
      ...setLayout,
      seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 0, y: 6, rotation: 0 }],
    };
    renderToStaticMarkup(
      <RoomMap
        layout={seated}
        seatViews={{ s: { state: "occupied", avatarSeed: "s", name: "Vy", look: null } }}
        items={[]}
        zoom={2}
        presenceView={{ ...view(xidach(null)), presence: { s: "present" } }}
      />,
    );
    const table = vi.mocked(layoutTags).mock.calls.at(-1)![0].table ?? [];
    // 46 x 19.6 room px at zoom 2.
    const places = table.filter((b) => b.w === 92);
    expect(places).toHaveLength(7);
    expect(table.every((b) => b.w < 7 * 32 * 2)).toBe(true);
  });

  it("marks the map frame for the focus", () => {
    expect(html(xidach(null))).toMatch(/role="region"[^>]*data-map-frame/);
  });

  it("keeps the tags off the cards and the label while a round is on the table", () => {
    // A seat right under the table, with its name tag.
    const seated: RoomLayout = {
      ...layout,
      seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 4, y: 5, rotation: 0 }],
    };
    loaded.on = true;
    const obstacles = (table?: PresenceMapProps["xidach"]) => {
      vi.mocked(layoutTags).mockClear();
      renderToStaticMarkup(
        <RoomMap
          layout={seated}
          seatViews={{ s: { state: "occupied", avatarSeed: "s", name: "Vy", look: null } }}
          items={[]}
          zoom={2}
          presenceView={{ ...view(table), presence: { s: "present" } }}
        />,
      );
      return vi.mocked(layoutTags).mock.calls.at(-1)![0].table ?? [];
    };
    const art = { w: 3 * 32 * 2, h: (2 * 32 + 16) * 2 };
    const without = obstacles();
    expect(without).not.toContainEqual(expect.objectContaining(art));
    const withRound = obstacles(xidach(null));
    expect(withRound).toContainEqual(expect.objectContaining(art));
    // The label too.
    expect(withRound).toContainEqual(expect.objectContaining({ w: 200, h: 36 }));
  });

  it("keeps the label and the button off the jukebox and the lifted Buy button", () => {
    loaded.on = true;
    const furnished: RoomLayout = {
      ...layout,
      fixtures: [
        ...layout.fixtures,
        { id: "j", sprite: JUKEBOX_KEY, x: 1, y: 3, rotation: 0 },
        { id: "k", sprite: KIOSK_KEY, x: 10, y: 5, rotation: 0 },
      ],
    };
    const avoided = (lifted: boolean) => {
      vi.mocked(xidachPlaces).mockClear();
      renderToStaticMarkup(
        <RoomMap
          layout={furnished}
          seatViews={{}}
          items={[]}
          zoom={2}
          presenceView={{
            ...view(xidach("join")),
            arena: undefined,
            jukebox: { playing: false, onOpen: () => {} },
            kiosk: { onOpen: () => {}, buy: { onBuy: () => {}, lifted } },
          }}
        />,
      );
      return vi.mocked(xidachPlaces).mock.calls.at(-1)![3]!.avoid!;
    };
    const buy = (lifted: boolean) => avoided(lifted).find((b) => b.w === 64 && b.h === 44)!;
    expect(buy(true).y).toBeLessThan(buy(false).y);
    // The jukebox's own button: its footprint on screen.
    const manifest = JSON.parse(
      readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
    );
    const jukebox = buildDrawList(furnished, {}, manifest, {}, () => false, {
      jukebox: { playing: false },
    }).jukebox!;
    expect(avoided(false)).toContainEqual(
      expect.objectContaining({ w: jukebox.w * 2, h: jukebox.h * 2 }),
    );
  });

  it("shows the button only when there is one", () => {
    expect(html(xidach("join"))).toContain('data-map-xidach=""');
  });

  describe("with people on the chairs (SIM-304.1)", () => {
    /** The bounds of this room's map, as the draw list has them. */
    const bounds = () => {
      const manifest = JSON.parse(
        readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
      );
      return buildDrawList(setLayout, {}, manifest, {}, () => false, { depth: true }).bounds;
    };
    const set = { x: 2 * 32, y: 32, w: 7 * 32, h: 5 * 32 };
    const scene = read("r").state.round!;
    const banker = scene.banker.memberId;
    const seatOne = scene.players[0]!;
    const motion = (id: string, chair: number, at = { x: 2, y: 1 }) => {
      const c = XIDACH_CHAIRS[chair]!;
      return {
        ...atLobby({ seed: id, look: null }, { x: 0, y: 0 }),
        rest: {
          kind: "sit" as const,
          tile: { x: at.x + c.x, y: at.y + c.y },
          dir: c.dir,
          chair,
        },
      };
    };
    const member = (memberId: string, name: string, status: "busy" | null = null) => ({
      memberId,
      name,
      status,
      who: { seed: memberId, look: null },
    });
    const lobby = [member(banker, "Lan Ngồi", "busy"), member(seatOne.memberId, "Đang Đi")];
    const render = (table: PresenceMapProps["xidach"], map = setLayout, zoom = 2) => {
      loaded.on = true;
      vi.mocked(FollowTags).mockClear();
      vi.mocked(layoutTags).mockClear();
      vi.mocked(xidachPlaces).mockClear();
      return renderToStaticMarkup(
        <RoomMap
          layout={map}
          seatViews={{}}
          items={[]}
          zoom={zoom}
          minZoom={0.5}
          presenceView={{ ...view(table), arena: undefined, lobby }}
        />,
      );
    };
    afterEach(() => {
      sitting.motions = null;
      sitting.own = null;
    });
    const names = (out: string) =>
      [...out.matchAll(/<button[^>]*data-map-xidach-name="([^"]*)"[^>]*><span[^>]*>([^<]*)</g)].map(
        (m) => [m[1], m[2]],
      );

    it("shows a seated participant's tag instead of the place name, and one still away at the place", () => {
      sitting.motions = new Map([[banker, motion(banker, 0)]]);
      const out = render(xidach(null));
      expect(names(out)).toHaveLength(7);
      expect(names(out)[0]).toEqual(["banker", "Lan Ngồi"]);
      expect(names(out)[1]).toEqual(["1", seatOne.name]);
      expect(out).toContain(`data-follow-tag="${banker}"`);
      expect(out.match(/data-follow-tag=/g)).toHaveLength(2);
    });

    it("shows the viewer's own tag once they sit on a chair", () => {
      sitting.own = motion(banker, 0);
      const out = render(xidach(null));
      expect(names(out)[0]).toEqual(["banker", "Lan Ngồi"]);
      const seats = vi.mocked(FollowTags).mock.calls.at(-1)![0].seats;
      expect(seats.find((s) => s.id === banker)!.chair!.tag).not.toBeNull();
    });

    it("keeps a status pill off the name of a participant still away", () => {
      const three = scene.players.find((p) => p.seat === 3)!;
      sitting.motions = new Map([[three.memberId, motion(three.memberId, 3)]]);
      loaded.on = true;
      vi.mocked(FollowTags).mockClear();
      vi.mocked(XidachNames).mockClear();
      renderToStaticMarkup(
        <RoomMap
          layout={setLayout}
          seatViews={{}}
          items={[]}
          zoom={1}
          presenceView={{
            ...view(xidach(null)),
            arena: undefined,
            lobby: [member(three.memberId, "Ba Bận", "busy")],
          }}
        />,
      );
      const seats = vi.mocked(FollowTags).mock.calls.at(-1)![0].seats;
      const { pill } = seats.find((s) => s.id === three.memberId)!.chair!;
      const away = vi
        .mocked(XidachNames)
        .mock.calls.at(-1)![0]
        .places.find((n) => n.chair === 1)!.box;
      expect(
        pill === null ||
          pill.x + pill.w <= away.x ||
          away.x + away.w <= pill.x ||
          pill.y + pill.h <= away.y ||
          away.y + away.h <= pill.y,
      ).toBe(true);
    });

    it("gives FollowTags the boxes of a seated person, and only of them", () => {
      sitting.motions = new Map([[banker, motion(banker, 0)]]);
      render(xidach(null));
      const seats = vi.mocked(FollowTags).mock.calls.at(-1)![0].seats;
      const [tag] = chairTags([{ chair: 0, name: "Lan Ngồi", pillW: 60 }], set, bounds(), 2);
      expect(seats.find((s) => s.id === banker)!.chair!.tag).toEqual(tag!.box);
      expect(seats.find((s) => s.id === banker)!.chair!.pill).not.toBeNull();
      expect(seats.find((s) => s.id === seatOne.memberId)!.chair).toBeUndefined();
    });

    it("keeps the seat tags off the chair tags and pills, also with no round", () => {
      sitting.motions = new Map([[banker, motion(banker, 0)]]);
      const seated: RoomLayout = {
        ...setLayout,
        seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 0, y: 6, rotation: 0 }],
      };
      loaded.on = true;
      vi.mocked(layoutTags).mockClear();
      const out = renderToStaticMarkup(
        <RoomMap
          layout={seated}
          seatViews={{ s: { state: "occupied", avatarSeed: "s", name: "Vy", look: null } }}
          items={[]}
          zoom={2}
          presenceView={{
            ...view(undefined),
            arena: undefined,
            lobby,
            presence: { s: "present" },
            xidach: { button: null, onPress: () => {}, snapshot: null },
          }}
        />,
      );
      const tags = names(out);
      expect(tags).toEqual([["banker", "Lan Ngồi"]]);
      const table = vi.mocked(layoutTags).mock.calls.at(-1)![0].table ?? [];
      expect(table).toHaveLength(2);
      expect(table[0]).toMatchObject({ w: 120, h: 16 });
      expect(table[1]).toMatchObject({ h: 18 });
    });

    it("asks for the label alone over dealt cards, and with the button while bets are made", () => {
      const args = (status: "betting" | "players") => {
        const table = xidach(null);
        table.snapshot.state.round!.status = status;
        loaded.on = true;
        vi.mocked(xidachPlaces).mockClear();
        renderToStaticMarkup(
          <RoomMap
            layout={setLayout}
            seatViews={{}}
            items={[]}
            zoom={2}
            presenceView={{
              ...view(table),
              arena: undefined,
              move: { ownSeatId: null, onAwayChange: () => {}, handle: { current: null } },
            }}
          />,
        );
        return vi.mocked(xidachPlaces).mock.calls.at(-1)![3]!;
      };
      expect(args("players")).toMatchObject({ button: false, cards: { length: 7 } });
      expect(args("betting")).toMatchObject({ button: true, cards: [] });
    });

    it("gives the label the slots of all seven chairs, seated or not, and the pills shown", () => {
      const args = () => vi.mocked(xidachPlaces).mock.calls.at(-1)![3]!;
      render(xidach(null));
      const empty = args();
      const slots = chairTagSlots(set, bounds(), 2);
      for (const slot of slots.slice(3)) expect(empty.avoid).toContainEqual(slot);
      expect(empty.art!.y).toBe(Math.min(...slots.slice(0, 3).map((s) => s.y)));
      sitting.motions = new Map([[banker, motion(banker, 0)]]);
      render(xidach(null));
      const taken = args();
      // The banker's pill raises the set; everything kept off stays where it was.
      expect(taken.art!.y).toBeLessThan(empty.art!.y);
      expect(taken.avoid).toEqual([...empty.avoid!, expect.objectContaining({ h: 18 })]);
    });

    it("keeps the label off a side participant's place after they sit", () => {
      const three = scene.players.find((p) => p.seat === 3)!;
      const avoid = () => vi.mocked(xidachPlaces).mock.calls.at(-1)![3]!.avoid!;
      render(xidach(null));
      const empty = avoid();
      sitting.motions = new Map([[three.memberId, motion(three.memberId, 3)]]);
      const out = render(xidach(null));
      // Seated but not in the lobby of this render: no character, so no tag.
      expect(names(out)[3]).toEqual(["3", three.name]);
      lobby.push(member(three.memberId, "Ba Ngồi"));
      const seated = render(xidach(null));
      lobby.pop();
      expect(names(seated)[3]).toEqual(["3", "Ba Ngồi"]);
      expect(avoid()).toEqual(empty);
    });

    it("names a guest beside the away participant, and at the top wall the guest's tag alone", () => {
      sitting.motions = new Map([[banker, motion(banker, 1)]]);
      const both = render(xidach(null));
      expect(names(both)).toHaveLength(8);
      const places = vi.mocked(XidachNames).mock.calls.at(-1)![0].places;
      expect(places.filter((p) => p.guest).map((p) => [p.chair, p.name])).toEqual([
        [1, "Lan Ngồi"],
      ]);
      expect(names(both).filter((n) => n[0] === "1")).toEqual([
        ["1", seatOne.name],
        ["1", "Lan Ngồi"],
      ]);
      const top: RoomLayout = {
        ...setLayout,
        fixtures: [{ id: "t", sprite: "table.xidach.large", x: 2, y: 0, rotation: 0 }],
      };
      sitting.motions = new Map([[banker, motion(banker, 1, { x: 2, y: 0 })]]);
      const walled = render(xidach(null), top);
      expect(names(walled).filter((n) => n[0] === "1")).toEqual([["1", "Lan Ngồi"]]);
    });

    it("zoomed out, leaves a raised name out only where a guest sits on that chair", () => {
      const lower: RoomLayout = {
        ...setLayout,
        h: 10,
        fixtures: [{ id: "t", sprite: "table.xidach.large", x: 2, y: 3, rotation: 0 }],
      };
      sitting.motions = new Map([[banker, motion(banker, 1, { x: 2, y: 3 })]]);
      const guest = render(xidach(null), lower, 0.6);
      expect(names(guest).filter((n) => n[0] === "1")).toEqual([["1", "Lan Ngồi"]]);
      expect(names(guest).filter((n) => n[0] === "2")).toHaveLength(1);
    });

    it("leaves the old table's arguments as they were", () => {
      render(xidach(null), layout);
      const args = vi.mocked(xidachPlaces).mock.calls.at(-1)![3]!;
      expect(args.avoid).toEqual([]);
      expect(args.art).toBeUndefined();
      expect(args.cards).toBeUndefined();
    });
  });
});

describe("RoomMap scene control (SIM-298)", () => {
  const room = (sprite: string): RoomLayout => ({
    w: 8,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [{ id: "t", sprite, x: 2, y: 3, rotation: 0 }],
  });
  const view: PresenceMapProps = {
    roomId: "r",
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
  };
  const html = (layout: RoomLayout, presenceView?: PresenceMapProps) => {
    loaded.on = true;
    return renderToStaticMarkup(
      <RoomMap layout={layout} seatViews={{}} items={[]} zoom={1} presenceView={presenceView} />,
    );
  };

  it("is on the check-in map of a room with a scene, named per scene, also when not checked in", () => {
    expect(html(room("scene.tet"), view)).toContain('aria-label="Step into the Tết corner"');
    expect(html(room("scene.tet.bench"), view)).toContain(
      'aria-label="Sit on the Tết bamboo bench"',
    );
  });

  it("has one control per scene, numbered by kind, top to bottom (SIM-308)", () => {
    const at = (id: string, sprite: string, x: number, y: number) => ({
      id,
      sprite,
      x,
      y,
      rotation: 0 as const,
    });
    const several: RoomLayout = {
      ...room("scene.tet"),
      fixtures: [
        at("low", "scene.tet", 0, 5),
        at("bench", "scene.tet.bench", 4, 3),
        at("high", "scene.tet", 0, 1),
      ],
    };
    const labels = [...html(several, view).matchAll(/aria-label="([^"]*Tết[^"]*)"/g)];
    expect(labels.map((m) => m[1])).toEqual([
      "Step into the Tết corner 1",
      "Sit on the Tết bamboo bench",
      "Step into the Tết corner 2",
    ]);
  });

  it("is not on the room page or without a scene", () => {
    expect(html(room("scene.tet"))).not.toContain("Tết corner");
    expect(html(room("bin.trash"), view)).not.toContain("Tết");
  });

  it("draws the same with and without the picture's two fields (SIM-299)", () => {
    const fields = { sceneCast: { current: null }, onScenePlace: () => {} };
    expect(html(room("scene.tet"), { ...view, ...fields })).toBe(html(room("scene.tet"), view));
  });
});

describe("RoomMap panel slot (GAM-16)", () => {
  const render = (p: { panelSlot?: React.ReactNode; cover?: React.ReactNode }) => {
    loaded.on = true;
    const html = renderToStaticMarkup(
      <RoomMap
        layout={{ w: 4, h: 3, floors: [], seats: [], fixtures: [] }}
        seatViews={{}}
        zoom={2}
        bottomRight={<b>light-marker</b>}
        {...p}
      />,
    );
    loaded.on = false;
    return html;
  };
  const slot = <i>slot-marker</i>;

  it("comes after the lightbulb in tab order, and is hidden under the cover", () => {
    const html = render({ panelSlot: slot });
    expect(html.indexOf("slot-marker")).toBeGreaterThan(html.indexOf("light-marker"));
    expect(html).toContain("<div><i>slot-marker</i></div>");
    expect(render({ panelSlot: slot, cover: <u /> })).toContain(
      '<div hidden=""><i>slot-marker</i></div>',
    );
    expect(render({})).not.toContain("slot-marker");
  });
});
