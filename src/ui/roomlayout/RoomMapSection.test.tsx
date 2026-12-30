import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MapLoadState, MapView } from "@/lib/sprites/map-view";
import { apiErrorMessage } from "../copy/api";
import { reportCopy } from "../copy/report";
import { roomlayoutCopy } from "../copy/roomlayout";
import { RoomMapSection, fitPending } from "./RoomMapSection";

const seen: {
  shapes?: unknown;
  zoom: number;
  zoomPlacement?: string;
  minZoom?: number;
  pending: boolean;
  mapActions?: unknown;
  topRight?: unknown;
  bottomRight?: unknown;
  panelSlot?: unknown;
  cover?: unknown;
}[] = [];
// The sheet store needs the signed-in provider; these tests draw the base atlas.
vi.mock("./useWornSheets", () => ({ useWornSheets: (base: unknown) => base }));
vi.mock("./RoomMap", async (orig) => {
  const actual = await orig<typeof import("./RoomMap")>();
  return {
    ...actual,
    RoomMap: (p: Parameters<typeof actual.RoomMap>[0]) => {
      seen.push({
        shapes: p.seatShapes,
        zoom: p.zoom,
        zoomPlacement: p.zoomPlacement,
        minZoom: p.minZoom,
        pending: p.onFit !== undefined,
        mapActions: p.mapActions,
        topRight: p.topRight,
        bottomRight: p.bottomRight,
        panelSlot: p.panelSlot,
        cover: p.cover,
      });
      return actual.RoomMap(p);
    },
  };
});

const view = (over: Partial<MapView> = {}): MapView => ({
  layout: {
    w: 4,
    h: 3,
    floors: [],
    seats: [{ id: "s1", code: "A1", sprite: "desk.single", x: 1, y: 1, rotation: 0 }],
    fixtures: [],
  },
  seatViews: {},
  seatDevices: {},
  items: [],
  unplaced: [],
  truncated: false,
  saved: true,
  version: 1,
  empty: false,
  ...over,
});
const render = (state: MapLoadState) =>
  renderToStaticMarkup(<RoomMapSection state={state} onRetry={() => {}} onSelect={() => {}} />);
const ready = (v: MapView): MapLoadState => ({ status: "ready", view: v, errorCode: null });

describe("RoomMapSection", () => {
  it("fill: the card fills its parent from lg; without it the card keeps its own height", () => {
    const state: MapLoadState = { status: "loading", view: null, errorCode: null };
    const filled = renderToStaticMarkup(
      <RoomMapSection state={state} onRetry={() => {}} onSelect={() => {}} fill />,
    );
    expect(filled).toContain("lg:h-full lg:min-h-0");
    expect(render(state)).not.toContain("lg:h-full");
  });

  it("loading state", () => {
    const html = render({ status: "loading", view: null, errorCode: null });
    expect(html).toContain(roomlayoutCopy.heading);
    expect(html).toContain(roomlayoutCopy.loading);
  });

  it("error shows the API message and a retry button", () => {
    const html = render({ status: "error", view: null, errorCode: "unavailable" });
    expect(html).toContain(apiErrorMessage("unavailable"));
    expect(html).toContain(roomlayoutCopy.retry);
    expect(html).not.toContain(roomlayoutCopy.loading);
  });

  it("error state: Report this problem next to Retry; ready/loading: absent", () => {
    expect(render({ status: "error", view: null, errorCode: null })).toContain(
      reportCopy.reportThis,
    );
    expect(render({ status: "loading", view: null, errorCode: null })).not.toContain(
      reportCopy.reportThis,
    );
    expect(render(ready(view()))).not.toContain(reportCopy.reportThis);
  });

  it("empty map shows emptyMap copy", () => {
    expect(render(ready(view({ empty: true })))).toContain(roomlayoutCopy.emptyMap);
  });

  it("a ready map starts at the atlas loading view in static markup", () => {
    expect(render(ready(view()))).toContain(roomlayoutCopy.loading);
  });

  it("shows the unplaced note with the count (1 and 3) and the truncated note", () => {
    const one = render(ready(view({ unplaced: [{ id: "u1", code: "A9" }] })));
    expect(one).toContain(roomlayoutCopy.unplacedNote(1));
    const three = render(
      ready(view({ unplaced: ["a", "b", "c"].map((c) => ({ id: c, code: c })), truncated: true })),
    );
    expect(three).toContain(roomlayoutCopy.unplacedNote(3));
    expect(three).toContain(roomlayoutCopy.truncated(500));
    expect(render(ready(view()))).not.toContain("not placed");
  });
});

describe("RoomMapSection zoom props", () => {
  const ok = ready(view());
  it("defaults: RoomMap receives zoom 2 and zoomPlacement above; heading and panHint shown", () => {
    seen.length = 0;
    const html = render(ok);
    expect(seen.at(-1)).toMatchObject({ zoom: 2, zoomPlacement: "above" });
    expect(html).toContain(roomlayoutCopy.heading);
    expect(html).toContain(roomlayoutCopy.panHint);
  });
  it("defaultZoom 1, zoomPlacement corner, bare: RoomMap receives 1 and corner; no heading row", () => {
    seen.length = 0;
    const html = renderToStaticMarkup(
      <RoomMapSection
        state={ok}
        onRetry={() => {}}
        onSelect={() => {}}
        defaultZoom={1}
        zoomPlacement="corner"
        bare
      />,
    );
    expect(seen.at(-1)).toMatchObject({ zoom: 1, zoomPlacement: "corner" });
    expect(html).not.toContain(roomlayoutCopy.heading);
    expect(html).not.toContain(roomlayoutCopy.panHint);
  });
  it("without fitToFrame: not pending, no minZoom (default 1), zoom 2", () => {
    seen.length = 0;
    render(ok);
    expect(seen.at(-1)).toMatchObject({ zoom: 2, pending: false, minZoom: undefined });
  });
  it("fitToFrame with a fitKey renders RoomMap pending with minZoom 0.1", () => {
    seen.length = 0;
    renderToStaticMarkup(
      <RoomMapSection state={ok} onRetry={() => {}} onSelect={() => {}} fitToFrame fitKey="r1" />,
    );
    expect(seen.at(-1)).toMatchObject({ pending: true, minZoom: 0.1 });
  });
  it("fitPending: same key false, new key true, no key false, fitToFrame off false", () => {
    const fit = { key: "r1", floor: 0.4 };
    expect(fitPending(fit, "r1", true)).toBe(false);
    expect(fitPending(fit, "r2", true)).toBe(true);
    expect(fitPending(null, "r1", true)).toBe(true);
    expect(fitPending(null, undefined, true)).toBe(false);
    expect(fitPending(null, "r1", false)).toBe(false);
  });
});

describe("RoomMapSection seat shapes", () => {
  it("passes view.seatShapes to RoomMap; a view without them passes undefined", () => {
    const shapes = {
      s1: { mode: "chair" as const, deskKey: null, chairKey: "chair.office", setId: "x" },
    };
    seen.length = 0;
    render(ready(view({ seatShapes: shapes })));
    expect(seen.at(-1)?.shapes).toBe(shapes);
    render(ready(view()));
    expect(seen.at(-1)?.shapes).toBeUndefined();
  });
});

describe("RoomMapSection export gating", () => {
  const withExport = (state: MapLoadState) =>
    renderToStaticMarkup(
      <RoomMapSection state={state} onRetry={() => {}} onSelect={() => {}} exportName="A-101" />,
    );
  it("no export while loading, on error, for an empty layout or before the atlas is ready", () => {
    for (const state of [
      { status: "loading", view: null, errorCode: null } as MapLoadState,
      { status: "error", view: null, errorCode: "unavailable" } as MapLoadState,
      ready(view({ empty: true })),
      ready(view()),
    ]) {
      expect(withExport(state)).not.toContain(roomlayoutCopy.capture);
    }
  });
});

describe("RoomMapSection map actions", () => {
  it("passes mapActions to RoomMap", () => {
    const actions = <button type="button">Back to my seat</button>;
    seen.length = 0;
    renderToStaticMarkup(
      <RoomMapSection
        state={ready(view())}
        onRetry={() => {}}
        onSelect={() => {}}
        exportName="A-101"
        mapActions={actions}
      />,
    );
    expect(seen.at(-1)?.mapActions).toBe(actions);
  });
});

describe("RoomMapSection top right", () => {
  it("passes topRight to RoomMap", () => {
    const slot = <button type="button">Music</button>;
    seen.length = 0;
    renderToStaticMarkup(
      <RoomMapSection
        state={ready(view())}
        onRetry={() => {}}
        onSelect={() => {}}
        topRight={slot}
      />,
    );
    expect(seen.at(-1)?.topRight).toBe(slot);
  });
});

describe("RoomMapSection lights (D211)", () => {
  const run = (state: MapLoadState, lights: boolean) => {
    seen.length = 0;
    renderToStaticMarkup(
      <RoomMapSection state={state} onRetry={() => {}} onSelect={() => {}} lights={lights} />,
    );
    return seen.at(-1);
  };

  it("passes the lights button to a loaded map only when asked, with the map not covered", () => {
    const on = run(ready(view()), true);
    expect(on?.bottomRight).toBeDefined();
    expect(on?.cover).toBeUndefined();
    expect(run(ready(view()), false)?.bottomRight).toBeUndefined();
  });

  it("renders no map, so no lights button, on an empty map", () => {
    expect(run(ready(view({ empty: true })), true)).toBeUndefined();
  });

  it("passes the panel's place to RoomMap, and none without it", () => {
    const slot = <div />;
    seen.length = 0;
    renderToStaticMarkup(
      <RoomMapSection
        state={ready(view())}
        onRetry={() => {}}
        onSelect={() => {}}
        panelSlot={slot}
      />,
    );
    expect(seen.at(-1)?.panelSlot).toBe(slot);
    render(ready(view()));
    expect(seen.at(-1)?.panelSlot).toBeUndefined();
  });
});
