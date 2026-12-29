"use client";

import { useEffect, useMemo, useState } from "react";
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

/** Where the players stand: below their machine, beside it, two next to each other below it, far, or walking past. */
export type Near = "below" | "side" | "pair" | "far" | "walk";
const WALK_EVERY_MS = 6000;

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

export function TugMapDemo(props: Props) {
  return (
    <ApiFetchProvider value={noApi}>
      <main className="p-2" data-tug-map-demo="">
        <Demo {...props} />
      </main>
    </ApiFetchProvider>
  );
}
