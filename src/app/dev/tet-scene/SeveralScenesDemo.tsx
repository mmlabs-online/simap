"use client";

import { useRef } from "react";
import type { LobbyMember } from "@/lib/presence/home";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { SCENE_TET_BENCH_KEY, SCENE_TET_KEY } from "@/lib/sprites/scene";
import { sceneIdAt, scenePlaces } from "@/lib/sprites/scene-spots";
import { walkGrid, type Tile } from "@/lib/sprites/walk-path";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import { ScenePictureButton } from "@/ui/scene-picture/ScenePictureButton";
import { ScenePictureHost } from "@/ui/scene-picture/ScenePictureHost";
import { useScenePicture } from "@/ui/scene-picture/useScenePicture";
import { useIsDesktop } from "@/ui/useIsDesktop";

// Several scenes in one room (SIM-308): two Tết corners one behind the other with 2 empty rows between them, and the
// bamboo bench beside them. The upper corner is full; the lower one and the bench have room. Fixture data, no API.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));
/** How long the fake server takes to answer. */
const ANSWER_MS = 300;

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

const LAYOUT: RoomLayout = {
  w: 10,
  h: 9,
  floors: [{ sprite: "floor.tet.red", x: 0, y: 0, w: 10, h: 9 }],
  seats: [],
  fixtures: [
    at(SCENE_TET_KEY, 1, 2),
    at(SCENE_TET_KEY, 1, 6),
    at(SCENE_TET_BENCH_KEY, 6, 4),
    at("decor.tet.mai", 8, 7),
  ],
};
const GRID = walkGrid(LAYOUT, registrySpecs);

const OTHERS = [
  { id: "sev-hang", name: "Nguyễn Thị Hằng", pet: "pet.cat_orange", x: 1, y: 3 },
  { id: "sev-anh", name: "Trần Đức Anh", pet: "pet.shiba", x: 2, y: 3 },
  { id: "sev-minh", name: "Lê Hoàng Minh", pet: "pet.dino", x: 3, y: 3 },
  { id: "sev-thu", name: "Đặng Minh Thư", pet: "pet.butterfly", x: 1, y: 7 },
  { id: "sev-khoa", name: "Bùi Đăng Khoa", pet: "pet.magician", x: 8, y: 5 },
];
const ME = { id: "sev-me", name: "Huỳnh Gia Bảo", pet: "pet.shiba" };

const member = (p: { id: string; name: string; pet: string }): LobbyMember => ({
  memberId: p.id,
  name: p.name,
  status: null,
  who: { seed: p.id, look: null, pet: p.pet },
});
const TAKEN = new Set(OTHERS.map((p) => `${p.x},${p.y}`));

export function SeveralScenesDemo() {
  const picture = useScenePicture();
  const desktop = useIsDesktop();
  const handle = useRef<MoveHandle | null>(null);
  // Like the server: the place asked for, or with `any` a free one of the same scene.
  const onAsk = (tile: Tile, any: boolean) => {
    window.setTimeout(() => {
      const free = scenePlaces(GRID, sceneIdAt(GRID, tile)!).filter(
        (t) => !TAKEN.has(`${t.x},${t.y}`),
      );
      const given = free.find((t) => t.x === tile.x) ?? (any ? free[0] : undefined);
      if (given) handle.current?.sceneAccepted(given);
      else handle.current?.sceneRefused(tile, any, "spot_taken");
    }, ANSWER_MS);
  };
  return (
    <ApiFetchProvider value={noApi}>
      <section className="w-full max-w-2xl" data-several-demo="">
        <RoomMap
          layout={LAYOUT}
          seatViews={{}}
          items={[]}
          zoom={desktop ? 2 : 1}
          exportName="demo"
          mapActions={<ScenePictureButton picture={picture} />}
          presenceView={{
            roomId: "several",
            presence: {},
            openTags: [],
            onOpenTag: () => {},
            busy: false,
            focusSeat: null,
            lobby: [...OTHERS, ME].map(member),
            positions: Object.fromEntries(OTHERS.map((p) => [p.id, { x: p.x, y: p.y, sit: true }])),
            sceneCast: picture.sceneCast,
            onScenePlace: picture.onScenePlace,
            move: {
              ownSeatId: null,
              ownMemberId: ME.id,
              takenSitSpots: TAKEN,
              onAwayChange: () => {},
              onAsk,
              handle,
            },
          }}
        />
        <ScenePictureHost picture={picture} />
      </section>
    </ApiFetchProvider>
  );
}
