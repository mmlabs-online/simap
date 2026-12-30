"use client";

import { useMemo, useState } from "react";
import { characterOfView } from "@/lib/character-look/resolve";
import { ARENA_KEY } from "@/lib/sprites/arena";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY, XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import { CHECKIN_ZOOM_MIN } from "@/lib/sprites/zoom";
import { tableButton } from "@/lib/xidach/sheet";
import type { Card } from "@/lib/xidach/rules";
import { roundViewFor, type RoomXidachState, type RoundRecord } from "@/lib/xidach/view";
import { XidachTableList } from "@/ui/checkin/XidachTableList";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap, type PresenceMapProps } from "@/ui/roomlayout/RoomMap";
import type { XidachApi } from "@/ui/xidach/table-api";
import { useRoomXidach } from "@/ui/xidach/useRoomXidach";
import * as fx from "@/ui/xidach/xidach-fixtures";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";
import { busyBattle } from "../../roommap-busy/busy-fixture";

const ROOM = "demo";
/** The map reads uploaded wardrobe art through `apiFetch`; the demo has no API and no uploaded art. */
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));
/** `?names=long`: the longest kind of Vietnamese names, to see them shortened. */
const LONG_NAMES = [
  "Nguyễn Hoàng Phương Thảo",
  "Trần Nguyễn Minh Khôi",
  "Lê Thị Ngọc Quỳnh",
  "Phạm Đặng Gia Huy",
  "Huỳnh Thị Bích Phượng",
  "Võ Trường Giang",
  "Đỗ Ngọc Khánh Linh",
];
const W = 11;
const H = 9;

/** `?seated=1`: the looks of the seven on the chairs, banker first: hats, tall pets and every status. */
const HATS = ["khan-dong", "khan-man", "baseball-cap", "peaked-cap"] as const;
const SITTER_PETS = [
  "chibi_girl",
  "detective_kid",
  "suit_boy",
  "magician",
  "kungfu_kid",
  "dress_girl",
  "coat_boy",
] as const;
const STATUSES = ["busy", "in_call", "chill", "need_help", "busy", null, "in_call"] as const;
const sitterWho = (memberId: string, i: number) => ({
  seed: memberId,
  look: null,
  pet: `pet.${SITTER_PETS[i]}`,
  character: {
    // Skin, hair and clothes from the member id, as for anyone who chose no look.
    ...characterOfView({ look: null }, memberId),
    face: i % 2 === 0 ? "glasses" : null,
    headwear: {
      item: HATS[i % HATS.length]!,
      hairMode: i % HATS.length < 2 ? ("full" as const) : ("trim" as const),
    },
    hand: null,
  },
});

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

/** `?cards=5`: every hand is five cards, the widest there is. */
const FIVE: Card[][] = [
  ["AS", "KH", "2D", "3C", "4S"],
  ["10H", "6C", "3D", "2S", "AH"],
  ["QS", "JD", "KC", "9H", "8D"],
  ["9D", "8S", "7H", "QC", "JS"],
  ["7C", "5H", "4D", "10S", "KD"],
  ["6S", "QH", "5D", "AC", "10C"],
  ["3H", "4C", "5S", "6H", "2C"],
];

function record(q: Record<string, string | undefined>): RoundRecord | null {
  const state = q.state ?? "reveal";
  const players = Math.min(6, Math.max(0, Number(q.players ?? 6)));
  if (state === "empty") return null;
  if (state === "betting") {
    return fx.recordFixture(fx.PLAYED.slice(0, players).map(({ cards: _, ...p }) => p));
  }
  const base = fx.dealtFixture({
    status: state === "players" ? "players" : state === "banker" ? "banker" : "finished",
    players,
    ...(q.cards === "5" && { banker: FIVE[0] }),
  });
  if (q.cards === "5") {
    base.hands = base.hands.map((h, i) => ({ ...h, cards: FIVE[i + 1]!, cardCount: 5 }));
  }
  if (q.names === "long") {
    base.banker = { ...base.banker, name: LONG_NAMES[0]! };
    base.hands = base.hands.map((h, i) => ({ ...h, name: LONG_NAMES[i + 1]! }));
  }
  // The reveal stays on screen (`?hold=0`: its real 10 s).
  return state === "reveal" && q.hold !== "0"
    ? { ...base, endedAt: Date.parse(fx.FIXTURE_NOW) + 600_000 }
    : base;
}

/**
 * Dev-only: the xì dách table on the real `RoomMap`. Query: `state` (empty, betting, players, banker, reveal),
 * `players` (0-6), `you` (spectator, player, banker), `cards=5`, `zoom`, `near=0`, `edge=top`, `arena` (left, right),
 * `people=1` (someone behind, in front, beside and seated in the row below), `table=large` (the 7 x 5 set),
 * `rows=9` (the height of the room round the large set), `names=long`, `edge=left`, `right`, `top`, `bottom` or `corner`, `seated=1` (seven people on the chairs of the large
 * set), `away=1` (seat 3 stands elsewhere), `away=p1` (player 1 does).
 */
export function XidachMapDemo({ query: q }: { query: Record<string, string | undefined> }) {
  const [zoom, setZoom] = useState(Number(q.zoom ?? 2));
  const [pressed, setPressed] = useState(0);
  const large = q.table === "large";
  // `edge=left`: the set against the left wall; `corner`: top left.
  const atLeft = q.edge === "left" || q.edge === "corner";
  const atTop = q.edge === "top" || q.edge === "corner";
  const rows = large ? Number(q.rows ?? H + 1) : H;
  const table = {
    x: atLeft ? 0 : q.edge === "right" ? W - (large ? 7 : 3) : large ? 2 : 4,
    y: atTop ? 0 : q.edge === "bottom" ? rows - (large ? 5 : 2) : large ? 2 : 3,
  };
  const viewer =
    q.you === "player" ? fx.MINH.memberId : q.you === "banker" ? fx.LAN.memberId : "viewer";

  const api = useMemo(
    () =>
      ({
        room: () => {
          const r = record(q);
          const value: RoomXidachState = {
            serverNow: fx.FIXTURE_NOW,
            hasTable: true,
            enabled: true,
            round: r && roundViewFor(viewer, r, Date.parse(fx.FIXTURE_NOW)),
          };
          const now = performance.now();
          return Promise.resolve({
            ok: true as const,
            value: { value, sentAtPerf: now, receivedAtPerf: now },
          });
        },
      }) as unknown as XidachApi,
    [q, viewer],
  );
  const read = useRoomXidach(api, ROOM, { active: true, live: true });

  const layout = useMemo<RoomLayout>(
    () => ({
      w: W,
      h: rows,
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: W, h: rows }],
      seats: [
        { ...at("desk.single", 0, q.seated === "1" ? rows - 2 : 1), id: "far", code: "A1" },
        // The desk below the set, where there is room for it.
        ...(table.y + (large ? 7 : 4) <= rows
          ? [
              {
                ...at("desk.single", table.x + 1, table.y + (large ? 6 : 3)),
                id: "below",
                code: "A2",
              },
            ]
          : []),
      ],
      fixtures: [
        at("plant.tall", W - 1, q.edge === "right" || q.seated === "1" ? rows - 2 : 0),
        at(large ? XIDACH_LARGE_KEY : XIDACH_TABLE_KEY, table.x, table.y),
        ...(q.arena ? [at(ARENA_KEY, q.arena === "left" ? 1 : 7, table.y)] : []),
      ],
    }),
    [large, rows, table.x, table.y, q.arena, q.edge, q.seated],
  );
  const views = useMemo<Record<string, SeatView>>(
    () => ({
      far: { state: "occupied", avatarSeed: "far", name: "Phúc", look: null },
      ...(q.people === "1" && {
        below: { state: "occupied", avatarSeed: "below", name: "Vy", look: null },
      }),
    }),
    [q.people],
  );
  const items = useMemo(() => [], []);
  const people = useMemo(() => {
    if (q.seated === "1") {
      const names = [fx.LAN, ...fx.PLAYED.slice(0, 6)];
      const members = names.map((p, i) => ({
        memberId: p.memberId,
        name: q.names === "long" ? LONG_NAMES[i]! : p.name,
        status: STATUSES[i]!,
        who: sitterWho(p.memberId, i),
      }));
      return {
        lobby: members,
        positions: Object.fromEntries(
          members.map((m, i) => {
            const c = XIDACH_CHAIRS[i]!;
            return [
              m.memberId,
              (q.away === "1" && i === 3) || (q.away === "p1" && i === 1)
                ? { x: W - 1, y: table.y + 1, sit: false }
                : { x: table.x + c.x, y: table.y + c.y, sit: true },
            ];
          }),
        ),
      };
    }
    if (q.people !== "1") return undefined;
    const who = (memberId: string, name: string) => ({
      memberId,
      name,
      status: null,
      who: { seed: memberId, look: null },
    });
    return {
      lobby: [who("behind", "Sau"), who("front", "Trước"), who("beside", "Bên")],
      positions: {
        // On the large set: three of its open tiles.
        behind: { x: table.x + (large ? 2 : 1), y: table.y - (large ? 0 : 1), sit: false },
        front: { x: table.x + (large ? 1 : 0), y: table.y + (large ? 4 : 2), sit: false },
        beside: { x: table.x + (large ? 6 : 3), y: table.y + 1, sit: false },
      },
    };
  }, [q.people, q.seated, q.away, q.names, large, table.x, table.y]);
  const arena = useMemo(() => {
    if (!q.arena) return undefined;
    const now = Date.parse(fx.FIXTURE_NOW);
    return {
      button: null,
      onPress: () => {},
      snapshot: {
        state: {
          serverNow: fx.FIXTURE_NOW,
          arena: true,
          enabled: true,
          battle: { ...busyBattle(1, now), roomId: ROOM },
        },
        clock: { serverMs: now, atPerf: 0 },
      },
    };
  }, [q.arena]);

  const near = q.near !== "0";
  const you = read.state?.round?.you;
  const presenceView: PresenceMapProps = {
    roomId: ROOM,
    presence: { far: "present", ...(q.people === "1" && { below: "present" as const }) },
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
    ...people,
    arena,
    xidach: {
      button: tableButton({
        near,
        superAdmin: false,
        ownLive:
          you !== undefined && you !== "spectator" && read.state?.round?.status !== "finished",
        room: read.state,
      }),
      onPress: () => setPressed((n) => n + 1),
      snapshot: read.snapshot,
    },
  };

  return (
    <main className="space-y-2 p-2" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <p role="status" className="sr-only">
        {pressed > 0 ? `pressed ${pressed}` : ""}
      </p>
      <ApiFetchProvider value={noApi}>
        <RoomMap
          layout={layout}
          seatViews={views}
          items={items}
          zoom={zoom}
          onZoom={setZoom}
          minZoom={CHECKIN_ZOOM_MIN}
          zoomPlacement="corner"
          presenceView={presenceView}
          topRight={<XidachTableList snapshot={read.snapshot} roomId={ROOM} />}
        />
      </ApiFetchProvider>
    </main>
  );
}
