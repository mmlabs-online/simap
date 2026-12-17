import Link from "next/link";
import type { ReactNode } from "react";
import { CHECKIN_PATH, roomDetailHref } from "@/lib/nav";
import type { RoomDto } from "@/lib/rooms/types";
import { roomsCopy } from "../copy/rooms";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { useSession } from "../session";
import { OccupancyRing } from "./OccupancyRing";

/** One room: code, name, floor, seat summary and the occupancy ring. The code links to the room page (D47). */
export function RoomCard({ room, actions }: { room: RoomDto; actions?: ReactNode }) {
  const tier = useSession()?.tier;
  // A User has no Rooms pages (D108): the code links to check-in.
  const href =
    tier === "user"
      ? `${CHECKIN_PATH}?room=${encodeURIComponent(room.code)}`
      : roomDetailHref(room.code);
  return (
    <Card as="article" className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-subtitle text-text-primary">
            {href ? (
              <Link href={href} className="hover:underline">
                {room.code}
              </Link>
            ) : (
              room.code
            )}
          </h2>
          <p className="truncate text-label text-text-primary">{room.name}</p>
          {room.floor && <p className="text-label text-text-secondary">{room.floor}</p>}
          {room.disabled && (
            <p className="mt-1">
              <Pill tone="warning" icon="block" label={roomsCopy.disabledMark} />
            </p>
          )}
          {room.lobby ? (
            <p className="mt-1">
              <Pill tone="neutral" icon="group" label={roomsCopy.lobbyMark} />
            </p>
          ) : (
            <p className="mt-1 text-label text-text-secondary">
              {roomsCopy.seatsSummary(room.occupiedCount, room.seatCount)}
            </p>
          )}
        </div>
        {!room.lobby && <OccupancyRing occupied={room.occupiedCount} total={room.seatCount} />}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </Card>
  );
}
