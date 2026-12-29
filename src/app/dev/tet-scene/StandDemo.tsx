"use client";

import { useMemo, useRef, useState } from "react";
import { characterOfView } from "@/lib/character-look/resolve";
import { roomFrame } from "@/lib/layout-ai/frame";
import { WALL_TILES, wallRing } from "@/lib/layout-ai/walls";
import type { LobbyMember } from "@/lib/presence/home";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView, Zoom } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { SCENE_TET_KEY } from "@/lib/sprites/scene";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";

// The Tết corner's standing spots (SIM-298) on the real map: three members stand in it, with their pets and name tags,
// and in the walled room another member sits at a desk behind the backdrop. Fixture data, no API.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

/** The scene stands at (x, y); its three places are the tiles of its front row, y + 1. */
type Stander = { id: string; name: string; headwear?: "khan-man" | "khan-dong"; pet: string };
type Demo = {
  id: string;
  layout: RoomLayout;
  scene: { x: number; y: number };
  standers: readonly Stander[];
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
  id: "stand-walled",
  layout: {
    w: 12,
    h: 9,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 9 }],
    seats: [desk(4, 3, 1), desk(1, 3, 2)],
    fixtures: [...WALLS, at(SCENE_TET_KEY, 4, 4)],
  },
  scene: { x: 4, y: 4 },
  standers: [
    { id: "stand-hang", name: "Nguyễn Thị Hằng", headwear: "khan-man", pet: "pet.cat_orange" },
    { id: "stand-anh", name: "Trần Đức Anh", pet: "pet.shiba" },
    { id: "stand-minh", name: "Lê Hoàng Minh", headwear: "khan-dong", pet: "pet.dino" },
  ],
  seatViews: {
    s1: { state: "occupied", avatarSeed: "stand-behind", name: "Phạm Thu Trang", look: null },
    s2: { state: "occupied", avatarSeed: "stand-beside", name: "Võ Quốc Bảo", look: null },
  },
};

const LOBBY: Demo = {
  id: "stand-lobby",
  layout: {
    w: 10,
    h: 7,
    floors: [{ sprite: "floor.tet.red", x: 0, y: 0, w: 10, h: 7 }],
    seats: [],
    fixtures: [at("decor.tet.mai", 1, 2), at(SCENE_TET_KEY, 4, 2), at("decor.tet.dao", 8, 2)],
  },
  scene: { x: 4, y: 2 },
  standers: [
    { id: "lobby-thu", name: "Đặng Minh Thư", headwear: "khan-dong", pet: "pet.shiba" },
    { id: "lobby-khoa", name: "Bùi Đăng Khoa", headwear: "khan-man", pet: "pet.magician" },
    { id: "lobby-ngoc", name: "Đỗ Bảo Ngọc", pet: "pet.butterfly" },
  ],
  seatViews: {},
};

const member = (s: Stander): LobbyMember => ({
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

function Stage({ demo, zoom }: { demo: Demo; zoom: Zoom }) {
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
        lobby: demo.standers.map(member),
        positions: Object.fromEntries(
          demo.standers.map((s, i) => [
            s.id,
            { x: demo.scene.x + i, y: demo.scene.y + 1, sit: true },
          ]),
        ),
      }}
    />
  );
}

type Answer = "free" | "refused-once" | "full";
const ANSWERS: readonly Answer[] = ["free", "refused-once", "full"];
/** How long the fake server takes to answer. */
const ANSWER_MS = 300;
const ME: Stander = { id: "stand-me", name: "Huỳnh Gia Bảo", pet: "pet.shiba" };

// The viewer is checked in to this lobby: clicks and the keyboard ask a fake server, which gives a free place, refuses
// the first ask, or is full.
function Interactive({ zoom }: { zoom: Zoom }) {
  const [answer, setAnswer] = useState<Answer>("free");
  const handle = useRef<MoveHandle | null>(null);
  const others = LOBBY.standers.slice(0, answer === "full" ? 3 : 1);
  const lobby = useMemo(() => [...others, ME].map(member), [others.length]);
  const y = LOBBY.scene.y + 1;
  const free = [1, 2].map((i) => ({ x: LOBBY.scene.x + i, y }));
  const onAsk = (tile: { x: number; y: number }, any: boolean) => {
    window.setTimeout(() => {
      if (answer === "full" || (answer === "refused-once" && !any)) {
        handle.current?.sceneRefused(tile, any, "spot_taken");
      } else {
        handle.current?.sceneAccepted(free.find((t) => t.x === tile.x) ?? free[0]);
      }
    }, ANSWER_MS);
  };
  return (
    <div className="space-y-2" data-stand-demo="interactive">
      <div className="flex gap-2 font-mono text-sm">
        {ANSWERS.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={answer === a}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setAnswer(a)}
          >
            {a}
          </button>
        ))}
      </div>
      <RoomMap
        key={answer}
        layout={LOBBY.layout}
        seatViews={LOBBY.seatViews}
        items={[]}
        zoom={zoom}
        presenceView={{
          roomId: "stand-interactive",
          presence: {},
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          lobby,
          positions: Object.fromEntries(
            others.map((s, i) => [s.id, { x: LOBBY.scene.x + i, y, sit: true }]),
          ),
          move: {
            ownSeatId: null,
            ownMemberId: ME.id,
            takenSitSpots: new Set(others.map((_, i) => `${LOBBY.scene.x + i},${y}`)),
            onAwayChange: () => {},
            onAsk,
            handle,
          },
        }}
      />
    </div>
  );
}

export function StandDemo({ zoom }: { zoom: Zoom }) {
  return (
    <ApiFetchProvider value={noApi}>
      <div data-stand-demo="walled">
        <Stage demo={WALLED} zoom={zoom} />
      </div>
      <div data-stand-demo="lobby">
        <Stage demo={LOBBY} zoom={zoom} />
      </div>
      <Interactive zoom={zoom} />
    </ApiFetchProvider>
  );
}
