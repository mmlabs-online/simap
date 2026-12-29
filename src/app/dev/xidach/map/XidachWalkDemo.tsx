"use client";

import { useMemo, useRef, useState } from "react";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY, xidachTableRect } from "@/lib/sprites/xidach";
import { registrySpecs } from "@/lib/sprites/item-spec";
import { CHECKIN_ZOOM_MIN } from "@/lib/sprites/zoom";
import { roundViewFor, type RoundRecord } from "@/lib/xidach/view";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { Button } from "@/ui/Button";
import { BackToChairButton } from "@/ui/checkin/BackToChairButton";
import { useXidachChair, type XidachChair } from "@/ui/checkin/useXidachChair";
import { movementCopy } from "@/ui/copy/movement";
import { RoomMap, type PresenceMapProps } from "@/ui/roomlayout/RoomMap";
import type { XidachApi } from "@/ui/xidach/table-api";
import { useRoomXidach } from "@/ui/xidach/useRoomXidach";
import { useXidach } from "@/ui/xidach/useXidach";
import { XidachHost } from "@/ui/xidach/XidachHost";
import * as fx from "@/ui/xidach/xidach-fixtures";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";

const ROOM = fx.FIXTURE_ROOM_ID;
const ME = fx.MINH;
const SET = { x: 2, y: 1 };
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));
const LAYOUT: RoomLayout = {
  w: 11,
  h: 9,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 11, h: 9 }],
  seats: [{ id: "me", code: "A1", sprite: "desk.single", x: 8, y: 6, rotation: 0 }],
  fixtures: [{ id: "set", sprite: XIDACH_LARGE_KEY, ...SET, rotation: 0 }],
};
const VIEWS: Record<string, SeatView> = {
  me: { state: "occupied", avatarSeed: ME.memberId, name: ME.name, look: null },
};
/** Already in the round: the banker and two players, seated. */
const OTHERS = [fx.LAN, fx.BINH, fx.THAO];

/**
 * Dev-only (`?walk=1`): the viewer checked in beside the large set, with the real bet sheet, walk and buttons
 * (SIM-304). `lost=1`: the chair write gets no answer. `refused=1`: it is refused with `not_your_chair`.
 */
export function XidachWalkDemo({ query: q }: { query: Record<string, string | undefined> }) {
  const [zoom, setZoom] = useState(Number(q.zoom ?? 2));
  const record = useRef<RoundRecord>(fx.recordFixture(fx.TWO_BETS));
  const handle = useRef<MoveHandle | null>(null);
  const chairRef = useRef<XidachChair | null>(null);
  const [away, setAway] = useState(false);

  const api = useMemo(() => {
    const timed = <T,>(value: T) => {
      const now = performance.now();
      return Promise.resolve({
        ok: true as const,
        value: { value, sentAtPerf: now, receivedAtPerf: now },
      });
    };
    const view = () => roundViewFor(ME.memberId, record.current, Date.parse(fx.FIXTURE_NOW), true);
    return {
      room: () =>
        timed({ serverNow: fx.FIXTURE_NOW, hasTable: true, enabled: true, round: view() }),
      mine: () =>
        timed({
          serverNow: fx.FIXTURE_NOW,
          enabled: true,
          balance: 300,
          round: view().you === "spectator" ? null : view(),
        }),
      bet: (_: string, i: { bet: number }) => {
        record.current = fx.recordFixture([...fx.TWO_BETS, { ...ME, bet: i.bet }]);
        return timed({ serverNow: fx.FIXTURE_NOW, round: view() });
      },
    } as unknown as XidachApi;
  }, []);
  const read = useRoomXidach(api, ROOM, { active: true, live: true });
  const xidach = useXidach(api, {
    roomId: ROOM,
    superAdmin: false,
    live: true,
    room: read.snapshot,
    near: true,
    refreshRoom: read.refresh,
    onAccepted: (c) => chairRef.current?.accepted(c),
  });
  const table = useMemo(() => xidachTableRect(LAYOUT.fixtures, registrySpecs), []);
  const chair = useXidachChair({
    map: handle,
    roomId: ROOM,
    steer: true,
    table,
    chair: xidach.chair,
    sheetOpen: xidach.sheet.kind !== "closed",
  });
  chairRef.current = chair;

  const items = useMemo(() => [], []);
  const others = useMemo(
    () => ({
      lobby: OTHERS.map((m) => ({
        memberId: m.memberId,
        name: m.name,
        status: null,
        who: { seed: m.memberId, look: null },
      })),
      positions: Object.fromEntries(
        OTHERS.map((m, i) => [
          m.memberId,
          { x: SET.x + XIDACH_CHAIRS[i]!.x, y: SET.y + XIDACH_CHAIRS[i]!.y, sit: true },
        ]),
      ),
    }),
    [],
  );
  const answer = (w: PositionWrite) => {
    if (w.kind !== "move" || !w.sit || (q.lost !== "1" && q.refused !== "1")) return;
    setTimeout(() => {
      if (q.refused !== "1") return chairRef.current?.refused("unavailable", w);
      handle.current?.chairRefused({ x: w.x, y: w.y });
    }, 2500);
  };
  const presenceView: PresenceMapProps = {
    roomId: ROOM,
    presence: { me: "present" },
    openTags: [],
    onOpenTag: () => {},
    busy: false,
    focusSeat: null,
    ...others,
    xidach: { button: xidach.button, onPress: xidach.press, snapshot: read.snapshot },
    move: {
      ownSeatId: "me",
      ownMemberId: ME.memberId,
      ...chair.move,
      onAwayChange: setAway,
      onDestination: answer,
      handle,
    },
  };

  return (
    <main className="space-y-2 p-2" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <ApiFetchProvider value={noApi}>
        <RoomMap
          layout={LAYOUT}
          seatViews={VIEWS}
          items={items}
          zoom={zoom}
          onZoom={setZoom}
          minZoom={CHECKIN_ZOOM_MIN}
          zoomPlacement="corner"
          presenceView={presenceView}
          exportName="demo"
          mapActions={
            <>
              {away && (
                <Button
                  type="button"
                  variant="pixel"
                  aria-label={movementCopy.backToSeatLabel}
                  onClick={() => handle.current?.intent({ kind: "seat" })}
                >
                  {movementCopy.backToSeat}
                </Button>
              )}
              {chair.showBack && <BackToChairButton onPress={chair.back} />}
            </>
          }
        />
      </ApiFetchProvider>
      <XidachHost xidach={xidach} arrival={chair.arrival} />
    </main>
  );
}
