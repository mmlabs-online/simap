"use client";

import { useEffect, useRef, useState } from "react";
import { characterOfView } from "@/lib/character-look/resolve";
import type { LobbyMember } from "@/lib/presence/home";
import { pictureDate } from "@/lib/scene-picture/text";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { SCENE_TET_BENCH_KEY, SCENE_TET_KEY } from "@/lib/sprites/scene";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import { useIsDesktop } from "@/ui/useIsDesktop";
import type { SceneCastReader } from "@/ui/roomlayout/useSceneCast";
import { makePictures, paintArt } from "@/ui/scene-picture/compose";
import { ScenePictureButton } from "@/ui/scene-picture/ScenePictureButton";
import { ScenePictureHost } from "@/ui/scene-picture/ScenePictureHost";
import { useScenePicture } from "@/ui/scene-picture/useScenePicture";

// Pictures of both Tết scenes (SIM-299), composed by the same code as the check-in page from a real map. Fixture data,
// no API.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));

const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

type Headwear = "khan-man" | "khan-dong";
/** `place`: 0 left, 1 middle, 2 right. */
type Person = { name: string; place: number; pet?: string; headwear?: Headwear };
type Shot = { id: string; scene: string; y: number; people: readonly Person[]; behind?: boolean };

const THAO = "Nguyễn Hoàng Phương Thảo";
const ANH = "Trần Đức Anh";
const HUYEN = "Lê Nguyễn Khánh Huyền";

const three = (pets: readonly (string | undefined)[]): Person[] => [
  { name: THAO, place: 0, pet: pets[0], headwear: "khan-man" },
  { name: ANH, place: 1, pet: pets[1] },
  { name: HUYEN, place: 2, pet: pets[2], headwear: "khan-dong" },
];

const SCENES = [SCENE_TET_KEY, SCENE_TET_BENCH_KEY] as const;
const SHOTS: readonly Shot[] = SCENES.flatMap((scene) => {
  const tag = scene === SCENE_TET_KEY ? "corner" : "bench";
  return [
    { id: `${tag}-small`, scene, y: 3, behind: true, people: three(["cat_orange", "shiba", ""]) },
    { id: `${tag}-big`, scene, y: 3, people: three(["dino", "butterfly", "magician"]) },
    { id: `${tag}-big2`, scene, y: 3, people: three(["magician", "dino", "dino"]) },
    { id: `${tag}-alone`, scene, y: 3, people: [{ name: HUYEN, place: 2, pet: "dino" }] },
    { id: `${tag}-top`, scene, y: 0, people: three(["shiba", undefined, "cat_orange"]) },
  ];
});

const X = 3;
const member = (p: Person, id: string): LobbyMember => ({
  memberId: id,
  name: p.name,
  status: null,
  who: {
    seed: id,
    look: null,
    ...(p.pet ? { pet: `pet.${p.pet}` } : {}),
    ...(p.headwear
      ? {
          character: {
            ...characterOfView({ look: null }, id),
            headwear: { item: p.headwear, hairMode: "full" as const },
          },
        }
      : {}),
  },
});

const desk = (x: number, y: number, n: number) => ({
  ...at("desk.single", x, y),
  id: `s${n}`,
  code: `A${n}`,
});

function Composed({ shot }: { shot: Shot }) {
  const reader = useRef<SceneCastReader | null>(null);
  const [urls, setUrls] = useState<{ off: string; on: string } | null>(null);
  const ids = shot.people.map((_, i) => `${shot.id}-${i}`);
  const layout: RoomLayout = {
    w: 9,
    h: 7,
    floors: [{ sprite: "floor.tet.red", x: 0, y: 0, w: 9, h: 7 }],
    seats: shot.behind ? [desk(3, 2, 1), desk(1, 2, 2)] : [],
    fixtures: [at(shot.scene, X, shot.y)],
  };
  const seatViews: Record<string, SeatView> = shot.behind
    ? {
        s1: { state: "occupied", avatarSeed: "behind", name: "Phạm Thu Trang", look: null },
        s2: { state: "occupied", avatarSeed: "beside", name: "Võ Quốc Bảo", look: null },
      }
    : {};

  useEffect(() => {
    let made: { off: string; on: string } | null = null;
    let gone = false;
    const timer = window.setInterval(() => {
      const cast = reader.current?.();
      if (!cast || cast.members.length !== shot.people.length) return;
      window.clearInterval(timer);
      const art = paintArt(cast);
      if (!art) return;
      void makePictures(art, pictureDate(Date.now()).label).then((p) => {
        if (!p || gone) return;
        made = { off: URL.createObjectURL(p.off), on: URL.createObjectURL(p.on) };
        setUrls(made);
      });
    }, 300);
    return () => {
      gone = true;
      window.clearInterval(timer);
      if (made) {
        URL.revokeObjectURL(made.off);
        URL.revokeObjectURL(made.on);
      }
    };
  }, [shot]);

  return (
    <section className="flex flex-wrap items-start gap-3">
      <div className="w-96">
        <RoomMap
          layout={layout}
          seatViews={seatViews}
          items={[]}
          zoom={1}
          presenceView={{
            roomId: shot.id,
            presence: Object.fromEntries(Object.keys(seatViews).map((id) => [id, "present"])),
            openTags: [],
            onOpenTag: () => {},
            busy: false,
            focusSeat: null,
            lobby: shot.people.map((p, i) => member(p, ids[i])),
            positions: Object.fromEntries(
              shot.people.map((p, i) => [ids[i], { x: X + p.place, y: shot.y + 1, sit: true }]),
            ),
            sceneCast: reader,
          }}
        />
      </div>
      {urls &&
        (["off", "on"] as const).map((k) => (
          // A blob URL made in the browser: nothing for the image optimiser to do.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={k}
            data-picture={`${shot.id}-${k}`}
            src={urls[k]}
            alt={`${shot.id}-${k}`}
            width={256}
          />
        ))}
    </section>
  );
}

const ME = "picture-me";
const FLOW_PEOPLE: readonly Person[] = [
  { name: THAO, place: 0, pet: "cat_orange", headwear: "khan-man" },
  { name: ANH, place: 2, pet: "dino" },
];

/** The whole flow (button, countdown, preview) with the own character already on the middle place. */
function Flow({ scene }: { scene: string }) {
  const picture = useScenePicture();
  const desktop = useIsDesktop();
  const handle = useRef<MoveHandle | null>(null);
  const y = 3;
  const ids = FLOW_PEOPLE.map((_, i) => `${scene}-flow-${i}`);
  const me: Person = { name: HUYEN, place: 1, pet: "shiba", headwear: "khan-dong" };
  return (
    <section className="w-full max-w-xl" data-picture-flow={scene}>
      <RoomMap
        layout={{
          w: 9,
          h: 7,
          floors: [{ sprite: "floor.tet.red", x: 0, y: 0, w: 9, h: 7 }],
          seats: [],
          fixtures: [at(scene, X, y)],
        }}
        seatViews={{}}
        items={[]}
        zoom={desktop ? 2 : 1}
        exportName="demo"
        mapActions={<ScenePictureButton picture={picture} />}
        presenceView={{
          roomId: `flow-${scene}`,
          presence: {},
          openTags: [],
          onOpenTag: () => {},
          busy: false,
          focusSeat: null,
          lobby: [...FLOW_PEOPLE.map((p, i) => member(p, ids[i])), member(me, ME)],
          positions: Object.fromEntries(
            FLOW_PEOPLE.map((p, i) => [ids[i], { x: X + p.place, y: y + 1, sit: true }]),
          ),
          sceneCast: picture.sceneCast,
          onScenePlace: picture.onScenePlace,
          move: {
            ownSeatId: null,
            ownMemberId: ME,
            onAwayChange: () => {},
            ownRemote: { kind: "move", x: X + me.place, y: y + 1, sit: true },
            ownRemoteInstant: true,
            handle,
          },
        }}
      />
      <ScenePictureHost picture={picture} />
    </section>
  );
}

export function PictureDemo() {
  return (
    <ApiFetchProvider value={noApi}>
      <div className="space-y-3" data-picture-demo="">
        {SCENES.map((s) => (
          <Flow key={s} scene={s} />
        ))}
        {SHOTS.map((s) => (
          <Composed key={s.id} shot={s} />
        ))}
      </div>
    </ApiFetchProvider>
  );
}
