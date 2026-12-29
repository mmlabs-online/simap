"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import type { LobbyMember } from "@/lib/presence/home";
import type { RoomLayout, Zoom } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { playMachine, tugMapScene, tugViewer } from "@/lib/tug/map-scene";
import { TUG_MATCH_MS, type TugRoomState } from "@/lib/tug/play";
import { TUG_OPPONENTS } from "@/lib/tug/rules";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import type { TugPlayApi } from "@/ui/tug/play-flow";
import type { RoomTugApi } from "@/ui/tug/room-api";
import { TugSheet, type TugSheetHandle } from "@/ui/tug/TugSheet";
import { useRoomTug } from "@/ui/tug/useRoomTug";
import { createDemoTugApi } from "../demo-server";

const noApi = () => Promise.resolve(new Response(null, { status: 404 }));
const ROOM = "tug-demo";
/** The made-up server's clock is this far ahead of the browser's. */
const SKEW_MS = 3_600_000;
/** `win` and `loss`: the first answer shows the play, the one read after this shows how it ended. */
const END_MS = 1200;

const NAMES = ["Lan", "Minh", "Hằng", "Khoa", "Ngọc", "Bảo", "Trang", "Thư", "Đức", "Vy"];
const LONG = [
  "Nguyễn Thị Minh Khai",
  "Trần Đặng Quốc Bảo",
  "Phạm Ngọc Phương Thảo",
  "Lê Hoàng Thiên Phúc",
  "Huỳnh Thị Mỹ Duyên",
];

/** Where the players stand: below their machine, beside it, two next to each other below it, far, or walking past. */
export type Near = "below" | "side" | "pair" | "far" | "walk";
const WALK_EVERY_MS = 6000;
/** The own member of `play=1`. */
const ME = "tug-demo-me";
const MY_NAME = "Sam";
/** Only what the sheet asks for the own character; the look is then the one of the member id. */
const playApiFetch: ApiFetch = (path) =>
  Promise.resolve(
    path === "/api/me"
      ? Response.json({
          tier: "user",
          email: "demo@example.com",
          member: { id: ME, displayName: MY_NAME, needsProfile: false },
        })
      : new Response(null, { status: 404 }),
  );

type Props = {
  state: string;
  n: number;
  rows: 1 | 2;
  /** The tile row of the (upper) machines. */
  row: number;
  zoom: Zoom | "fit";
  long: boolean;
  near: Near;
  status: boolean;
  play: PlayDemoOptions | null;
};

export type PlayDemoOptions = {
  /** A state of the made-up server of `/dev/tug`. */
  conn: string;
  takeMs: number | null;
  roomMs: number | null;
  /** What stands next to the first machine, with its buttons. */
  beside: keyof typeof BESIDE | null;
};

/** Machines side by side; with two rows the second is directly below the first (the tightest case). */
function machines(n: number, rows: 1 | 2, row: number, step: number) {
  const first = rows === 2 ? Math.ceil(n / 2) : n;
  return Array.from({ length: n }, (_, i) => {
    const lower = Math.floor(i / first);
    return { x: 1 + step * (i - lower * first), y: row + lower };
  });
}

function Demo({ state, n, rows, row, zoom, long, near, status }: Props) {
  // Beside: a free tile between machines, for the player.
  const places = useMemo(
    () => machines(n, rows, row, near === "side" ? 3 : 2),
    [n, rows, row, near],
  );
  const [fitted, setFitted] = useState<Zoom | null>(null);
  const [leg, setLeg] = useState(0);
  useEffect(() => {
    if (near !== "walk") return;
    const id = setInterval(() => setLeg((l) => l + 1), WALK_EVERY_MS);
    // The first leg starts soon after the machines are drawn.
    const first = setTimeout(() => setLeg(1), 1500);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [near]);
  const names = long ? LONG : NAMES;
  const api = useMemo<RoomTugApi>(() => {
    let start: number | null = null;
    return {
      async room() {
        const sentAtPerf = performance.now();
        start ??= sentAtPerf;
        const now = Date.now() + SKEW_MS;
        const ended = (state === "win" || state === "loss") && sentAtPerf - start >= END_MS;
        const playing = state === "busy" || state === "win" || state === "loss";
        const player = (i: number) => ({
          memberId: `p${i}`,
          name: names[i % names.length]!,
          opponent: TUG_OPPONENTS[(i + 1) % TUG_OPPONENTS.length]!.id,
        });
        const value: TugRoomState = {
          serverNow: new Date(now).toISOString(),
          enabled: state !== "off",
          pointsOn: true,
          eventRunning: false,
          machines: places.map((m, i) => ({
            ...m,
            player:
              playing && !(ended && i === 0)
                ? { ...player(i), until: new Date(now + TUG_MATCH_MS).toISOString() }
                : null,
          })),
          wins:
            state === "win" && ended
              ? [{ ...places[0]!, ...player(0), at: new Date(now).toISOString() }]
              : [],
        };
        return { ok: true, value: { value, sentAtPerf, receivedAtPerf: performance.now() } };
      },
    };
  }, [state, places, names]);
  const { snapshot, refresh } = useRoomTug(api, ROOM, {
    active: true,
    live: true,
    layoutVersion: 1,
  });
  useEffect(() => {
    if (state !== "win" && state !== "loss") return;
    const id = setTimeout(refresh, END_MS + 100);
    return () => clearTimeout(id);
  }, [state, refresh]);

  const layout = useMemo<RoomLayout>(() => {
    const w = Math.max(12, ...places.map((p) => p.x + 3));
    return {
      w,
      h: 9,
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w, h: 9 }],
      seats: [],
      fixtures: places.map((p, i) => ({
        id: `m${i}`,
        sprite: TUG_MACHINE_KEY,
        x: p.x,
        y: p.y,
        rotation: 0 as const,
      })),
    };
  }, [places]);
  // One player per machine, just below it (above it in the upper of two rows).
  const players = places.map((p, i) => {
    const above = rows === 2 && p.y === row;
    const under = p.y + (above ? -1 : 1);
    if (near === "side") return { memberId: `p${i}`, x: p.x + 2, y: p.y };
    if (near === "pair") return { memberId: `p${i}`, x: p.x, y: under };
    if (near === "far") return { memberId: `p${i}`, x: p.x, y: 8 };
    // Walking: the first player goes to and fro below the whole row, the others are away.
    if (near === "walk") {
      return i === 0
        ? { memberId: "p0", x: leg % 2 ? layout.w - 1 : 0, y: row + rows }
        : { memberId: `p${i}`, x: p.x, y: 8 };
    }
    return { memberId: `p${i}`, x: p.x + (i % 2), y: under };
  });
  // `pair`: a colleague right beside each player.
  const extra =
    near === "pair" ? players.map((p, i) => ({ ...p, memberId: `q${i}`, x: p.x + 1 })) : [];
  const standing = [...players, ...extra];
  const lobby: LobbyMember[] = standing.map((p, i) => ({
    memberId: p.memberId,
    name: names[i % names.length]!,
    status: status ? "in_call" : null,
    who: { seed: p.memberId, look: null },
  }));
  return (
    <RoomMap
      layout={layout}
      seatViews={{}}
      items={[]}
      zoom={zoom === "fit" ? (fitted ?? 1) : zoom}
      minZoom={0.4}
      onFit={zoom === "fit" && fitted === null ? (z) => setFitted(z ?? 1) : undefined}
      presenceView={{
        roomId: ROOM,
        openTags: [],
        onOpenTag: () => {},
        busy: false,
        focusSeat: null,
        lobby,
        positions: Object.fromEntries(
          standing.map((p) => [p.memberId, { x: p.x, y: p.y, sit: false }]),
        ),
        tug: { snapshot },
      }}
    />
  );
}

/** Where each neighbour goes, from the machines' row; the column of the first machine and the own start then. */
const BESIDE = {
  "kiosk-above": { sprite: "kiosk.lottery", x: 1, dy: -2, col: 1, own: -1 },
  kiosk: { sprite: "kiosk.lottery", x: 1, dy: 0, col: 3, own: 1 },
  arena: { sprite: "arena.pet", x: 3, dy: 0, col: 1, own: 1 },
  table: { sprite: "table.xidach", x: 3, dy: 0, col: 1, own: 1 },
  tet: { sprite: "scene.tet", x: 1, dy: -2, col: 1, own: 1 },
} as const;

type Player = NonNullable<TugRoomState["machines"][number]["player"]>;
const keyOf = (m: { x: number; y: number }) => `${m.x},${m.y}`;

/**
 * The map and the real sheet together: a made-up room whose machines the own matches and, with `take`, another member
 * take and free. `busy` starts with every machine taken, `off` with the game off.
 */
function PlayDemo({ state, n, rows, row, zoom, long, play }: Props & { play: PlayDemoOptions }) {
  const beside = play.beside ? BESIDE[play.beside] : null;
  const col = beside?.col ?? 1;
  const places = useMemo(
    () => machines(n, rows, row, 2).map((m) => ({ ...m, x: m.x + col - 1 })),
    [n, rows, row, col],
  );
  const layout = useMemo<RoomLayout>(() => {
    const w = Math.max(beside ? 16 : 12, ...places.map((p) => p.x + 3));
    return {
      w,
      h: 9,
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w, h: 9 }],
      seats: [],
      fixtures: [
        ...places.map((p, i) => ({
          id: `m${i}`,
          sprite: TUG_MACHINE_KEY,
          x: p.x,
          y: p.y,
          rotation: 0 as const,
        })),
        ...(beside
          ? [
              {
                id: "beside",
                sprite: beside.sprite,
                x: beside.x,
                y: Math.max(0, row + beside.dy),
                rotation: 0 as const,
              },
            ]
          : []),
      ],
    };
  }, [places, beside, row]);
  const names = long ? LONG : NAMES;
  const [roomId, setRoomId] = useState(ROOM);
  const [world] = useState(() => ({
    players: new Map<string, Player>(
      state === "busy"
        ? places.map((m, i) => [
            keyOf(m),
            {
              memberId: `p${i}`,
              name: names[i % names.length]!,
              opponent: TUG_OPPONENTS[(i + 1) % TUG_OPPONENTS.length]!.id,
              until: new Date(Date.now() + SKEW_MS + 600_000).toISOString(),
            },
          ])
        : [],
    ),
    wins: [] as TugRoomState["wins"],
    /** Play id to its machine. */
    plays: new Map<string, string>(),
  }));
  const read = useMemo(
    () =>
      (room: string): TugRoomState => ({
        serverNow: new Date(Date.now() + SKEW_MS).toISOString(),
        enabled: state !== "off",
        pointsOn: true,
        eventRunning: false,
        machines: places.map((m) => ({
          ...m,
          player: room === ROOM ? (world.players.get(keyOf(m)) ?? null) : null,
        })),
        wins: room === ROOM ? world.wins : [],
      }),
    [places, state, world],
  );
  const api = useMemo<RoomTugApi>(
    () => ({
      async room(room) {
        const sentAtPerf = performance.now();
        return {
          ok: true,
          value: { value: read(room), sentAtPerf, receivedAtPerf: performance.now() },
        };
      },
    }),
    [read],
  );
  const { snapshot, refresh } = useRoomTug(api, roomId, {
    active: true,
    live: true,
    layoutVersion: 1,
  });
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  // The made-up play server does not know the room, so its answers are written into the room here.
  const playApi = useMemo<TugPlayApi>(() => {
    const server = createDemoTugApi({ state: play.conn });
    return {
      mine: server.mine,
      async start(input) {
        const res = await server.start(input);
        if (res.ok) {
          const at = keyOf(input);
          world.plays.set(res.value.value.play.id, at);
          world.players.set(at, {
            memberId: ME,
            name: MY_NAME,
            opponent: input.opponent,
            until: new Date(Date.now() + SKEW_MS + TUG_MATCH_MS).toISOString(),
          });
          refreshRef.current();
        }
        return res;
      },
      async result(id, body) {
        const res = await server.result(id, body);
        const at = world.plays.get(id);
        if (res.ok && at) {
          world.plays.delete(id);
          world.players.delete(at);
          if (res.value.value.play.status === "won") {
            const [x, y] = at.split(",").map(Number) as [number, number];
            const { opponent } = res.value.value.play;
            const won = { x, y, memberId: ME, name: MY_NAME, opponent };
            world.wins = [{ ...won, at: new Date(Date.now() + SKEW_MS).toISOString() }];
          }
          refreshRef.current();
        }
        return res;
      },
    };
  }, [play.conn, world]);

  const [tile, setTile] = useState<{ roomId: string; x: number; y: number } | null>(null);
  const viewer = tugViewer({
    steer: roomId === ROOM,
    superAdmin: false,
    memberId: ME,
    roomId,
    tile,
  });
  const viewerRef = useRef(viewer);
  viewerRef.current = viewer;
  useEffect(() => {
    if (play.takeMs === null) return;
    const id = setTimeout(() => {
      const value = read(ROOM);
      const who = viewerRef.current;
      const boxes = places.map((p) => ({ ...p, w: 2, h: 1 }));
      const target =
        who &&
        playMachine({
          state: value,
          scene: tugMapScene(value, Date.parse(value.serverNow)),
          machines: boxes,
          viewer: who,
        });
      if (!target) return;
      world.players.set(keyOf(target), {
        memberId: "p-other",
        name: names[0]!,
        opponent: TUG_OPPONENTS[0]!.id,
        until: new Date(Date.now() + SKEW_MS + TUG_MATCH_MS).toISOString(),
      });
      refreshRef.current();
    }, play.takeMs);
    return () => clearTimeout(id);
  }, [play.takeMs, read, places, names, world]);
  useEffect(() => {
    if (play.roomMs === null) return;
    const id = setTimeout(() => setRoomId(`${ROOM}-2`), play.roomMs);
    return () => clearTimeout(id);
  }, [play.roomMs]);

  const [fitted, setFitted] = useState<Zoom | null>(null);
  /** The last press on a neighbour's button. */
  const [pressed, setPressed] = useState("");
  // A table with no round: its button shows.
  const [tableSnapshot] = useState(() => ({
    roomId: ROOM,
    readNo: 1,
    clock: { serverMs: Date.now() + SKEW_MS, atPerf: 0 },
    state: { serverNow: new Date().toISOString(), hasTable: true, enabled: true, round: null },
  }));
  const sheet = useRef<TugSheetHandle | null>(null);
  const move = useRef<MoveHandle | null>(null);
  return (
    <>
      <p data-pressed="" className="sr-only">
        {pressed}
      </p>
      <TugSheet handle={sheet} owner="demo" onMatch={() => refreshRef.current()} api={playApi} />
      <RoomMap
        layout={layout}
        seatViews={{}}
        items={[]}
        zoom={zoom === "fit" ? (fitted ?? 1) : zoom}
        minZoom={0.4}
        onFit={zoom === "fit" && fitted === null ? (z) => setFitted(z ?? 1) : undefined}
        presenceView={{
          roomId,
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          kiosk:
            beside?.sprite === "kiosk.lottery"
              ? {
                  onOpen: () => setPressed("kiosk"),
                  buy: { onBuy: () => setPressed("buy"), lifted: false },
                }
              : undefined,
          arena:
            beside?.sprite === "arena.pet"
              ? { button: "battle", onPress: () => setPressed("battle") }
              : undefined,
          xidach:
            beside?.sprite === "table.xidach"
              ? { button: "open", onPress: () => setPressed("table"), snapshot: tableSnapshot }
              : undefined,
          lobby: [{ memberId: ME, name: MY_NAME, status: null, who: { seed: ME, look: null } }],
          move:
            roomId === ROOM
              ? {
                  ownSeatId: null,
                  ownMemberId: ME,
                  onAwayChange: () => {},
                  // Within reach of the first machine.
                  ownRemote: { kind: "move", x: col, y: row + (beside?.own ?? 2), sit: false },
                  ownRemoteInstant: true,
                  onListenerTile: (t) =>
                    setTile((prev) =>
                      t && prev?.x === Math.round(t.x) && prev.y === Math.round(t.y)
                        ? prev
                        : t && { roomId: ROOM, x: Math.round(t.x), y: Math.round(t.y) },
                    ),
                  handle: move,
                  onAsk: () => setPressed("corner"),
                }
              : undefined,
          tug: {
            snapshot,
            viewer,
            onPlay: (t) => sheet.current?.open({ roomId, x: t.x, y: t.y }),
          },
        }}
      />
    </>
  );
}

export function TugMapDemo(props: Props) {
  return (
    <ApiFetchProvider value={props.play ? playApiFetch : noApi}>
      <main className="p-2" data-tug-map-demo="">
        {props.play ? <PlayDemo {...props} play={props.play} /> : <Demo {...props} />}
      </main>
    </ApiFetchProvider>
  );
}
