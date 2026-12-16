"use client";

import { useMemo, useState } from "react";
import type { SeatHistoryRange } from "@/lib/dashboard/seat-history";
import type { RoomDto } from "@/lib/rooms/types";
import type { Session } from "@/lib/session";
import { atLeastTier } from "@/lib/tier";
import { useApiFetch } from "../auth/api-fetch-context";
import { createSeatHistoryApi } from "./seat-history-api";
import { SeatUsageView } from "./SeatUsageView";
import { useSeatUsage } from "./useSeatUsage";

/** UI hint only: the seat-history route enforces Manager+ (withAuth); the role comes from the session. */
export const canViewSeatUsage = (session: Session | null): boolean =>
  session ? atLeastTier(session.tier, "manager") : false;

/** Mounted for Manager+ only, so a User never triggers the seat-history request. */
export function SeatUsageCard({
  rooms,
  roomsTruncated,
  totalRooms,
}: {
  rooms: RoomDto[];
  roomsTruncated: boolean;
  totalRooms: number;
}) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createSeatHistoryApi(apiFetch), [apiFetch]);
  const [range, setRange] = useState<SeatHistoryRange>(30);
  const [roomId, setRoomId] = useState<string | null>(null);
  const { state, reload } = useSeatUsage(api, range, roomId);
  return (
    <SeatUsageView
      state={state}
      range={range}
      roomId={roomId}
      rooms={rooms}
      roomsTruncated={roomsTruncated}
      totalRooms={totalRooms}
      onRangeChange={setRange}
      onRoomChange={setRoomId}
      onRetry={reload}
    />
  );
}
