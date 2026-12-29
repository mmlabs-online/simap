"use client";

import { characterOfView } from "@/lib/character-look/resolve";
import { roomFrame } from "@/lib/layout-ai/frame";
import { WALL_TILES, wallRing } from "@/lib/layout-ai/walls";
import type { LobbyMember } from "@/lib/presence/home";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView, Zoom } from "@/lib/sprites/layout";
import { SCENE_TET_BENCH_KEY } from "@/lib/sprites/scene";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";

// The Tết bamboo bench (SIM-300) on the real map: three members sit on it, with their pets and name tags, and in the
// walled room another member sits at a desk behind the backdrop. Fixture data, no API.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

/** The bench stands at (x, y); its three places are the tiles of its front row, y + 1. */
type Sitter = { id: string; name: string; headwear?: "khan-man" | "khan-dong"; pet: string };
type Demo = {
  id: string;
  layout: RoomLayout;
  bench: { x: number; y: number };
  sitters: readonly Sitter[];
  seatViews: Record<string, SeatView>;
};

const WALLS = wallRing(
  roomFrame(12, 9, true),
  registrySpecs,
  new Set<string>(Object.values(WALL_TILES)),
).tiles.map((t) => at(t.sprite, t.x, t.y));

const desk = (x: number, y: number, n: number) => ({
  ...at("desk.single", x, y),
  id: `s${n}`,
  code: `A${n}`,
});

const WALLED: Demo = {
  id: "bench-walled",
  layout: {
    w: 12,
    h: 9,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 9 }],
    seats: [desk(4, 3, 1), desk(1, 3, 2)],
    fixtures: [...WALLS, at(SCENE_TET_BENCH_KEY, 4, 4)],
  },
  bench: { x: 4, y: 4 },
  sitters: [
    { id: "bench-hang", name: "Nguyễn Thị Hằng", headwear: "khan-man", pet: "pet.cat_orange" },
    { id: "bench-anh", name: "Trần Đức Anh", pet: "pet.shiba" },
    { id: "bench-minh", name: "Lê Hoàng Minh", headwear: "khan-dong", pet: "pet.butterfly" },
  ],
  seatViews: {
    s1: { state: "occupied", avatarSeed: "bench-behind", name: "Phạm Thu Trang", look: null },
    s2: { state: "occupied", avatarSeed: "bench-beside", name: "Võ Quốc Bảo", look: null },
  },
};

const LOBBY: Demo = {
  id: "bench-lobby",
  layout: {
    w: 10,
    h: 7,
    floors: [{ sprite: "floor.tet.red", x: 0, y: 0, w: 10, h: 7 }],
    seats: [],
    fixtures: [at("decor.tet.mai", 1, 2), at(SCENE_TET_BENCH_KEY, 4, 2), at("decor.tet.dao", 8, 2)],
  },
  bench: { x: 4, y: 2 },
  sitters: [
    { id: "lobby-thu", name: "Đặng Minh Thư", headwear: "khan-dong", pet: "pet.shiba" },
    { id: "lobby-khoa", name: "Bùi Đăng Khoa", headwear: "khan-man", pet: "pet.magician" },
    { id: "lobby-ngoc", name: "Đỗ Bảo Ngọc", pet: "pet.cat_orange" },
  ],
  seatViews: {},
};

const member = (s: Sitter): LobbyMember => ({
  memberId: s.id,
  name: s.name,
  status: null,
  who: {
    seed: s.id,
    look: null,
    pet: s.pet,
    ...(s.headwear
      ? {
          character: {
            ...characterOfView({ look: null }, s.id),
            headwear: { item: s.headwear, hairMode: "full" as const },
          },
        }
      : {}),
  },
});

function Bench({ demo, zoom }: { demo: Demo; zoom: Zoom }) {
  return (
    <RoomMap
      layout={demo.layout}
      seatViews={demo.seatViews}
      items={[]}
      zoom={zoom}
      presenceView={{
        roomId: demo.id,
        presence: Object.fromEntries(
          Object.keys(demo.seatViews).map((id) => [id, "present" as const]),
        ),
        openTags: [],
        onOpenTag: () => {},
        busy: false,
        focusSeat: null,
        lobby: demo.sitters.map(member),
        positions: Object.fromEntries(
          demo.sitters.map((s, i) => [
            s.id,
            { x: demo.bench.x + i, y: demo.bench.y + 1, sit: true },
          ]),
        ),
      }}
    />
  );
}

export function BenchDemo({ zoom }: { zoom: Zoom }) {
  return (
    <ApiFetchProvider value={noApi}>
      <div data-bench-demo="walled">
        <Bench demo={WALLED} zoom={zoom} />
      </div>
      <div data-bench-demo="lobby">
        <Bench demo={LOBBY} zoom={zoom} />
      </div>
    </ApiFetchProvider>
  );
}
