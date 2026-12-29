"use client";

import { useEffect, useMemo } from "react";
import type { LobbyMember } from "@/lib/presence/home";
import type { RoomLayout, Zoom } from "@/lib/sprites/layout";
import { TUG_MACHINE_KEY } from "@/lib/sprites/tug";
import { TUG_MATCH_MS, type TugRoomState } from "@/lib/tug/play";
import { TUG_OPPONENTS } from "@/lib/tug/rules";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import type { RoomTugApi } from "@/ui/tug/room-api";
import { useRoomTug } from "@/ui/tug/useRoomTug";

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

type Props = {
  state: string;
  n: number;
  rows: 1 | 2;
  zoom: Zoom;
  long: boolean;
  near: boolean;
};

/** Machines side by side; with two rows the second is directly below the first (the tightest case). */
function machines(n: number, rows: 1 | 2) {
  const first = rows === 2 ? Math.ceil(n / 2) : n;
  return Array.from({ length: n }, (_, i) => {
    const lower = Math.floor(i / first);
    return { x: 1 + 2 * (i - lower * first), y: 3 + lower };
  });
}

function Demo({ state, n, rows, zoom, long, near }: Props) {
  const places = useMemo(() => machines(n, rows), [n, rows]);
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
    const above = rows === 2 && p.y === 3;
    return {
      memberId: `p${i}`,
      x: p.x + (i % 2),
      y: near ? p.y + (above ? -1 : 1) : 8,
    };
  });
  const lobby: LobbyMember[] = players.map((p, i) => ({
    memberId: p.memberId,
    name: names[i % names.length]!,
    status: null,
    who: { seed: p.memberId, look: null },
  }));
  return (
    <RoomMap
      layout={layout}
      seatViews={{}}
      items={[]}
      zoom={zoom}
      minZoom={0.4}
      presenceView={{
        roomId: ROOM,
        openTags: [],
        onOpenTag: () => {},
        busy: false,
        focusSeat: null,
        lobby,
        positions: Object.fromEntries(
          players.map((p) => [p.memberId, { x: p.x, y: p.y, sit: false }]),
        ),
        tug: { snapshot },
      }}
    />
  );
}

export function TugMapDemo(props: Props) {
  return (
    <ApiFetchProvider value={noApi}>
      <main className="p-2" data-tug-map-demo="">
        <Demo {...props} />
      </main>
    </ApiFetchProvider>
  );
}
