import { SEAT_HISTORY_RANGES, type SeatHistoryRange } from "@/lib/dashboard/seat-history";
import { emptyKind } from "@/lib/dashboard/seat-usage-chart";
import type { RoomDto } from "@/lib/rooms/types";
import { apiErrorMessage } from "../copy/api";
import { dashboardCopy } from "../copy/dashboard";
import { Button } from "../Button";
import { Card } from "../Card";
import { SegmentedFilter } from "../SegmentedFilter";
import { SeatUsageChart } from "./SeatUsageChart";
import type { SeatUsageState } from "./useSeatUsage";

const copy = dashboardCopy.usage;
const SELECT_ID = "seat-usage-room";

export type SeatUsageViewProps = {
  state: SeatUsageState;
  range: SeatHistoryRange;
  roomId: string | null;
  rooms: RoomDto[];
  roomsTruncated: boolean;
  totalRooms: number;
  onRangeChange: (range: SeatHistoryRange) => void;
  onRoomChange: (roomId: string | null) => void;
  onRetry: () => void;
};

/** The seat-usage card. Pure: state and handlers come from props. */
export function SeatUsageView({
  state,
  range,
  roomId,
  rooms,
  roomsTruncated,
  totalRooms,
  onRangeChange,
  onRoomChange,
  onRetry,
}: SeatUsageViewProps) {
  const { data } = state;
  const empty = data ? emptyKind(data.days) : null;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-subtitle text-text-primary">{copy.heading}</h2>
      <div className="flex flex-wrap gap-3">
        <SegmentedFilter
          ariaLabel={copy.rangeLabel}
          value={String(range)}
          options={SEAT_HISTORY_RANGES.map((r) => ({ value: String(r), label: copy.ranges[r] }))}
          onChange={(v) => onRangeChange(Number(v) as SeatHistoryRange)}
        />
        <div className="flex items-center gap-2">
          <label htmlFor={SELECT_ID} className="text-label text-text-secondary">
            {copy.roomLabel}
          </label>
          <select
            id={SELECT_ID}
            className="min-h-control rounded-lg border border-border-strong bg-surface px-2 text-label font-normal text-text-primary"
            value={roomId ?? ""}
            onChange={(e) => onRoomChange(e.target.value || null)}
          >
            <option value="">{copy.allRooms}</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {copy.roomOption(r.code, r.name)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {roomsTruncated && (
        <p className="text-caption text-text-secondary">
          {copy.roomsTruncated(rooms.length, totalRooms)}
        </p>
      )}

      {state.status === "loading" && (
        <div
          aria-busy="true"
          aria-label={copy.loading}
          className="h-48 animate-pulse rounded-lg bg-divider"
        />
      )}
      {state.status === "error" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(state.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={onRetry}>
            {dashboardCopy.retry}
          </Button>
        </div>
      )}
      {state.status === "ready" && data && (
        <div aria-busy={state.refreshing}>
          {empty ? (
            <p className="text-label text-text-secondary">
              {empty === "no-data" ? copy.empty : copy.noSeats}
            </p>
          ) : (
            <SeatUsageChart dto={data} />
          )}
        </div>
      )}
    </Card>
  );
}
