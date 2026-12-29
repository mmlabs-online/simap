import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomLayout } from "@/lib/sprites/layout";
import { atSeat, type Motion } from "@/lib/sprites/move";
import { buildDrawList } from "@/lib/sprites/placement";
import { layoutTags } from "@/lib/sprites/tag-layout";
import { xidachPlaces } from "@/lib/sprites/xidach-board";
import { roundViewFor } from "@/lib/xidach/view";
import { dealtFixture, FIXTURE_NOW, roomStateFixture } from "../xidach/xidach-fixtures";
import type { RoomTugSnapshot } from "../tug/useRoomTug";
import { RoomMap, type PresenceMapProps } from "./RoomMap";

const seen = vi.hoisted(() => ({
  remote: [] as unknown[],
  drawn: [] as unknown[],
  play: undefined as { at: unknown; onPress: () => void } | undefined,
  avoid: undefined as import("@/lib/sprites/follow").FollowAvoid | undefined,
}));
vi.mock("./FollowTags", async (importOriginal) => {
  const m = await importOriginal<typeof import("./FollowTags")>();
  return {
    ...m,
    FollowTags: ({ store }: { store: import("./FollowTags").FollowStore }) => {
      seen.avoid = store.avoid;
      return null;
    },
  };
});
vi.mock("./TugPlayButton", async (importOriginal) => {
  const m = await importOriginal<typeof import("./TugPlayButton")>();
  return {
    TugPlayButton: (p: Parameters<typeof m.TugPlayButton>[0]) => {
      seen.play = p;
      return <m.TugPlayButton {...p} />;
    },
  };
});
vi.mock("./useWornSheets", () => ({ useWornSheets: (base: unknown) => base }));
vi.mock("./useAtlas", () => ({
  useAtlas: () => ({
    atlas: {
      manifest: JSON.parse(
        readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
      ),
      image: {},
    },
    failed: false,
    setFailed: () => {},
  }),
}));
// The remote characters are set by effects, which a static render does not run.
vi.mock("./remoteMove", async (importOriginal) => {
  const m = await importOriginal<typeof import("./remoteMove")>();
  return {
    ...m,
    useRemoteMoves: () => ({
      motions: new Map((seen.remote as Motion[]).map((r) => [r.memberId, r])),
      store: {},
    }),
    useRemoteSync: () => {},
  };
});
vi.mock("./WalkLayer", () => ({
  WalkLayer: ({ remote }: { remote: unknown[] }) => {
    seen.drawn = remote;
    return null;
  },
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

const layout: RoomLayout = {
  w: 12,
  h: 10,
  floors: [],
  seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 1, y: 6, rotation: 0 }],
  fixtures: [
    { id: "m", sprite: "machine.tug", x: 1, y: 4, rotation: 0 },
    { id: "t", sprite: "table.xidach", x: 6, y: 4, rotation: 0 },
    { id: "k", sprite: "kiosk.lottery", x: 4, y: 4, rotation: 0 },
  ],
};
const NOW = Date.parse(FIXTURE_NOW);
const later = new Date(NOW + 60_000).toISOString();
const read = (roomId: string, enabled = true, playing = true): RoomTugSnapshot => ({
  roomId,
  clock: { serverMs: NOW, atPerf: performance.now() },
  state: {
    serverNow: FIXTURE_NOW,
    enabled,
    pointsOn: true,
    eventRunning: false,
    machines: [
      {
        x: 1,
        y: 4,
        player: playing ? { memberId: "p", name: "Lan", opponent: "cat", until: later } : null,
      },
    ],
    wins: [],
  },
});

function draw(
  tug?: PresenceMapProps["tug"],
  more: { fixtures?: RoomLayout["fixtures"]; move?: PresenceMapProps["move"] } = {},
) {
  vi.mocked(buildDrawList).mockClear();
  vi.mocked(layoutTags).mockClear();
  vi.mocked(xidachPlaces).mockClear();
  seen.drawn = [];
  seen.play = undefined;
  const html = renderToStaticMarkup(
    <RoomMap
      layout={{ ...layout, fixtures: [...layout.fixtures, ...(more.fixtures ?? [])] }}
      seatViews={{ s: { state: "occupied", avatarSeed: "s", name: "Vy", look: null } }}
      items={[]}
      zoom={2}
      presenceView={{
        roomId: "r",
        presence: { s: "present" },
        openTags: [],
        onOpenTag: () => {},
        busy: false,
        focusSeat: null,
        lobby: [{ memberId: "p", name: "Lan", status: null, who: { seed: "p", look: null } }],
        kiosk: { onOpen: () => {}, buy: { onBuy: () => {}, lifted: false } },
        xidach: {
          button: "join",
          onPress: () => {},
          snapshot: {
            roomId: "r",
            readNo: 1,
            clock: { serverMs: NOW, atPerf: performance.now() },
            state: { ...roomStateFixture, round: roundViewFor("x", dealtFixture({}), NOW) },
          },
        },
        tug,
        move: more.move,
      }}
    />,
  );
  return {
    html: html.replace(/_R_\w+_|:\w+:/g, ""),
    screens: vi.mocked(buildDrawList).mock.calls.at(-1)![5]!.tugScreens,
    tags: vi.mocked(layoutTags).mock.calls.at(-1)![0],
    table: vi.mocked(xidachPlaces).mock.calls.at(-1)![3],
    follow: seen.avoid!,
    remote: seen.drawn as Motion[],
  };
}

describe("RoomMap tug-of-war (SIM-295)", () => {
  const player: Motion = {
    ...atSeat("x", { seed: "p", look: null }),
    seatId: null,
    spawn: { x: 1, y: 5 },
    rest: { kind: "stand", tile: { x: 1, y: 5 }, dir: "e" },
  };
  beforeEach(() => {
    seen.remote = [player];
  });

  it("is unchanged without a read, with the game off, another room's read or free machines", () => {
    const before = draw();
    expect(before.screens).toBeUndefined();
    for (const tug of [
      { snapshot: null },
      { snapshot: read("r", false) },
      { snapshot: read("other") },
      { snapshot: read("r", true, false) },
    ]) {
      const after = draw(tug);
      expect(after.screens).toBeUndefined();
      expect(after.tags).toEqual(before.tags);
      expect(after.table).toEqual(before.table);
      // Follow tags give way to the table as before, and to no machine.
      expect(after.follow).toEqual(before.follow);
      expect(after.follow.screens).toEqual([]);
      expect(after.remote[0]).toBe(player);
      expect(after.html).not.toContain("data-map-tug-name");
      expect(after.html).not.toContain("data-map-tug-state");
      // Only an enabled game mounts the (empty) live region, so that a later win is announced.
      const on = tug.snapshot?.roomId === "r" && tug.snapshot.state.enabled;
      expect(after.html.includes("data-map-tug-said")).toBe(on);
      if (!on) expect(after.html).toBe(before.html);
    }
  });

  it("puts the opponent on the screen, faces the player and keeps tags and the table off the label", () => {
    const before = draw();
    const out = draw({ snapshot: read("r") });
    expect(out.screens).toEqual(new Map([["1,4", "cat"]]));
    expect(out.html).toContain("data-map-tug-name");
    expect(out.remote[0]!.rest).toEqual({ kind: "stand", tile: { x: 1, y: 5 }, dir: "n" });
    expect(player.rest).toMatchObject({ dir: "e" });
    const added = out.table.avoid!.filter(
      (b) => !before.table.avoid!.some((a) => a.x === b.x && a.y === b.y),
    );
    expect(added).toHaveLength(1);
    expect(out.tags.obstacles).toContainEqual(added[0]);
    // Follow tags and seat tags keep off the screen; the table's own boxes are as before.
    expect(out.follow.screens).toHaveLength(1);
    expect(out.tags.table).toContainEqual(out.follow.screens![0]);
    expect(out.follow.over).toEqual(before.follow.over);
    expect(out.follow.boxes).toHaveLength(before.follow.boxes.length);
  });
});

// SIM-295 with the standing spots of SIM-298: a machine in the row in front of the Tết corner, inside its headroom.
describe("RoomMap tug-of-war beside a scene item (PRE-17)", () => {
  const corner = [{ id: "c", sprite: "scene.tet", x: 1, y: 2, rotation: 0 as const }];
  const move: PresenceMapProps["move"] = {
    ownSeatId: null,
    ownMemberId: "me",
    onAwayChange: () => {},
    handle: { current: null },
  };

  it("draws both: the scene's control, the machine's words and screen", () => {
    seen.remote = [];
    const out = draw({ snapshot: read("r") }, { fixtures: corner, move });
    expect(out.screens).toEqual(new Map([["1,4", "cat"]]));
    expect(out.html).toContain("data-map-tug-name");
    expect(out.html).toContain('aria-label="Step into the Tết corner"');
  });

  it("adds no control or tab stop for the machine, and lets clicks through its words", () => {
    seen.remote = [];
    const controls = (html: string) => html.match(/<(button|a)\b[^>]*>|tabindex="[^"]*"/g) ?? [];
    const without = draw({ snapshot: null }, { fixtures: corner, move });
    const busy = draw({ snapshot: read("r") }, { fixtures: corner, move });
    // The same controls in the same order; a pill may move a tag, so only what they are is compared.
    const names = (html: string) =>
      controls(html).map((c) => /aria-label="[^"]*"/.exec(c)?.[0] ?? c.split(" ")[0]);
    expect(names(busy.html)).toEqual(names(without.html));
    const pill = /<div[^>]*data-map-tug-name[^>]*>/.exec(busy.html)![0];
    expect(pill).toContain("pointer-events-none");
    // Later in the page than the machine's words, so the scene's message is not under a name pill.
    expect(busy.html.indexOf("Step into the Tết corner")).toBeGreaterThan(
      busy.html.indexOf("data-map-tug-name"),
    );
  });

  it("does not turn a player who stands on a place of the scene", () => {
    const standing: Motion = {
      ...atSeat("x", { seed: "p", look: null }),
      seatId: null,
      rest: { kind: "sit", tile: { x: 1, y: 3 }, dir: "s", pose: "stand" },
    };
    seen.remote = [standing];
    const out = draw({ snapshot: read("r") }, { fixtures: corner, move });
    expect(out.remote[0]).toBe(standing);
  });
});

describe("RoomMap tug-of-war Play (SIM-295.1)", () => {
  const viewer = { memberId: "me", tile: { x: 1, y: 5 } };
  const free = () => read("r", true, false);
  const onPlay = vi.fn();
  beforeEach(() => {
    seen.remote = [];
    onPlay.mockClear();
  });

  it("shows on a free machine near the viewer and hands over that machine's tile", () => {
    const out = draw({ snapshot: free(), viewer, onPlay });
    expect(out.html).toContain("data-map-tug=");
    seen.play!.onPress();
    expect(onPlay.mock.calls).toEqual([[{ x: 1, y: 4 }]]);
  });

  it("shows in a room with a Tết scene, beside the scene's own control", () => {
    const corner = [{ id: "c", sprite: "scene.tet", x: 1, y: 2, rotation: 0 as const }];
    const out = draw({ snapshot: free(), viewer, onPlay }, { fixtures: corner });
    expect(out.html).toContain("data-map-tug=");
    expect(out.html).toContain('aria-label="Step into the Tết corner"');
    seen.play!.onPress();
    expect(onPlay.mock.calls).toEqual([[{ x: 1, y: 4 }]]);
  });

  it("keeps seat tags, follow tags and the table off the button", () => {
    const before = draw({ snapshot: free() });
    const out = draw({ snapshot: free(), viewer, onPlay });
    const box = seen.play!.at as { x: number; y: number; w: number; h: number };
    expect(box).toMatchObject({ w: 64, h: 44 });
    expect(out.tags.obstacles).toContainEqual(box);
    expect(out.follow.boxes).toContainEqual(box);
    expect(out.table.avoid).toContainEqual(box);
    expect(before.follow.boxes).not.toContainEqual(box);
  });

  it("shows none, and changes nothing, without a viewer, a machine to offer or onPlay", () => {
    const plain = draw({ snapshot: free() });
    for (const tug of [
      { snapshot: free(), viewer: null, onPlay },
      { snapshot: free(), viewer },
      { snapshot: free(), viewer: { memberId: "me", tile: { x: 9, y: 9 } }, onPlay },
    ]) {
      const out = draw(tug);
      expect(out.html).toBe(plain.html);
      expect(out.tags).toEqual(plain.tags);
      expect(out.follow).toEqual(plain.follow);
    }
    const without = draw();
    for (const tug of [
      { snapshot: null, viewer, onPlay },
      { snapshot: read("r", false), viewer, onPlay },
      { snapshot: read("other", true, false), viewer, onPlay },
    ]) {
      const out = draw(tug);
      expect(out.html).toBe(without.html);
      expect(out.tags).toEqual(without.tags);
      expect(out.table).toEqual(without.table);
      expect(out.follow).toEqual(without.follow);
    }
    expect(draw({ snapshot: read("r"), viewer, onPlay }).html).not.toContain("data-map-tug=");
  });
});

describe("RoomMap tug-of-war Play among other buttons (SIM-295.1)", () => {
  type Fixture = RoomLayout["fixtures"][number];
  type Case = {
    name: string;
    machine: [number, number];
    member: [number, number];
    fixtures: Fixture[];
  };
  const fixture = (sprite: string, x: number, y: number): Fixture => ({
    id: `${sprite}-${x}-${y}`,
    sprite,
    x,
    y,
    rotation: 0,
  });
  const cases: Case[] = [
    {
      name: "the kiosk above the machine",
      machine: [1, 5],
      member: [1, 4],
      fixtures: [fixture("kiosk.lottery", 1, 3)],
    },
    {
      name: "the kiosk beside the machine",
      machine: [3, 1],
      member: [3, 2],
      fixtures: [fixture("kiosk.lottery", 1, 1)],
    },
    {
      name: "the arena beside the machine",
      machine: [1, 1],
      member: [1, 2],
      fixtures: [fixture("arena.pet", 3, 1)],
    },
    {
      name: "the table beside the machine",
      machine: [1, 4],
      member: [1, 5],
      fixtures: [fixture("table.xidach", 3, 4)],
    },
    {
      name: "the Tết corner behind the machine",
      machine: [1, 4],
      member: [1, 5],
      fixtures: [fixture("scene.tet", 1, 2)],
    },
  ];

  /** The box of the one element of `html` that has `marker`, from its inline style. */
  function boxOf(html: string, marker: string, size?: { w: number; h: number }) {
    const tag = html.match(/<button[^>]*>/g)?.find((t) => t.includes(marker));
    if (!tag) return null;
    const px = (name: string) => Number(new RegExp(`[";]${name}:(-?[\\d.]+)`).exec(tag)![1]);
    return { x: px("left"), y: px("top"), w: size?.w ?? px("width"), h: size?.h ?? px("height") };
  }

  function show(c: Case, zoom: 0.6 | 1 | 2) {
    seen.play = undefined;
    seen.remote = [];
    const [x, y] = c.machine;
    const html = renderToStaticMarkup(
      <RoomMap
        layout={{
          w: 16,
          h: 10,
          floors: [],
          seats: [],
          fixtures: [fixture("machine.tug", x, y), ...c.fixtures],
        }}
        seatViews={{}}
        items={[]}
        zoom={zoom}
        minZoom={0.4}
        presenceView={{
          roomId: "r",
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          kiosk: { onOpen: () => {}, buy: { onBuy: () => {}, lifted: false } },
          arena: { button: "battle", onPress: () => {} },
          xidach: {
            button: "join",
            onPress: () => {},
            snapshot: {
              roomId: "r",
              readNo: 1,
              clock: { serverMs: NOW, atPerf: performance.now() },
              state: { ...roomStateFixture, round: null },
            },
          },
          tug: {
            snapshot: {
              ...read("r", true, false),
              state: { ...read("r", true, false).state, machines: [{ x, y, player: null }] },
            },
            viewer: { memberId: "me", tile: { x: c.member[0], y: c.member[1] } },
            onPlay: () => {},
          },
        }}
      />,
    );
    return {
      play: seen.play!.at as { x: number; y: number; w: number; h: number },
      others: {
        buy: boxOf(html, "data-map-kiosk-buy", { w: 64, h: 44 }),
        kiosk: boxOf(html, 'data-map-kiosk=""'),
        battle: boxOf(html, "data-map-arena", { w: 72, h: 44 }),
        table: boxOf(html, "data-map-xidach", { w: 104, h: 44 }),
        corner: boxOf(html, "Tết"),
      },
      canvas: { w: 16 * 32 * zoom, h: 10 * 32 * zoom },
    };
  }

  type B = { x: number; y: number; w: number; h: number };
  const share = (a: B, b: B) =>
    (Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
      Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) /
    (b.w * b.h);

  it.each(cases.flatMap((c) => ([0.6, 1, 2] as const).map((zoom) => ({ ...c, zoom }))))(
    "$name at zoom $zoom: covers no button or press area and stays in the map",
    (c) => {
      const { play, others, canvas } = show(c, c.zoom);
      for (const [name, o] of Object.entries(others))
        if (o) expect([name, share(play, o)]).toEqual([name, 0]);
      expect(play.x).toBeGreaterThanOrEqual(0);
      expect(play.y).toBeGreaterThanOrEqual(0);
      expect(play.x + play.w).toBeLessThanOrEqual(canvas.w);
      expect(play.y + play.h).toBeLessThanOrEqual(canvas.h);
      // At its own machine: over its column.
      const [x] = c.machine;
      expect(play.x).toBeLessThanOrEqual((x + 2) * 32 * c.zoom);
      expect(play.x + play.w).toBeGreaterThanOrEqual(x * 32 * c.zoom);
    },
  );

  // Under the art it would go behind the zoom control of a small map on a phone.
  it.each([4, 5])("row %i, the kiosk beside: moves aside before it goes under the art", (y) => {
    const c: Case = {
      name: "",
      machine: [3, y],
      member: [3, y + 1],
      fixtures: [fixture("kiosk.lottery", 1, y)],
    };
    const { play, others } = show(c, 0.6);
    expect(play.y + play.h).toBeLessThanOrEqual((y + 1) * 32 * 0.6);
    for (const o of Object.values(others)) if (o) expect(share(play, o)).toBe(0);
  });

  it("finds every other button that the cases mean to have", () => {
    const has = cases.map((c) =>
      Object.entries(show(c, 0.6).others)
        .flatMap(([k, o]) => (o ? [k] : []))
        .join(" "),
    );
    expect(has).toEqual(["buy kiosk", "buy kiosk", "battle", "table", "corner"]);
  });
});
