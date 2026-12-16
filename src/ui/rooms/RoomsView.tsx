import type { RoomDto } from "@/lib/rooms/types";
import { apiErrorMessage } from "../copy/api";
import { importCopy } from "../copy/import";
import { planRoomCopy } from "../copy/plan-room";
import { roomsCopy } from "../copy/rooms";
import { shellCopy } from "../copy/shell";
import { Button } from "../Button";
import { Card } from "../Card";
import { ReportProblemButton } from "../report/ReportProblemButton";
import { RoomCard } from "./RoomCard";

export type RoomsViewProps = {
  status: "loading" | "error" | "ready";
  rooms: RoomDto[];
  errorCode: string | null;
  canManage: boolean;
  onRetry: () => void;
  onNew: () => void;
  /** "New room from floor plan" (LAY-08 phase 3): the button shows only when this is passed. */
  onNewFromPlan?: () => void;
  onEdit: (room: RoomDto) => void;
  onDelete: (room: RoomDto) => void;
  onDisable: (room: RoomDto) => void;
  onEnable: (room: RoomDto) => void;
  /** Id of the room whose enable call is running. */
  enablingId?: string | null;
  /** Message of a failed enable call. */
  actionError?: string | null;
  /** Opens the import dialog; set only for an Admin (ROO-04), so others see no entry. */
  onImport?: () => void;
  /** Result of the last import. */
  notice?: string | null;
};

const GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

/** The Rooms page body. Pure: data and handlers come from props. Write actions render only for Admins. */
export function RoomsView({
  status,
  rooms,
  errorCode,
  canManage,
  onRetry,
  onNew,
  onNewFromPlan,
  onEdit,
  onDelete,
  onDisable,
  onEnable,
  enablingId = null,
  actionError = null,
  onImport,
  notice = null,
}: RoomsViewProps) {
  return (
    <div className="page-content flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-display text-text-primary">{shellCopy.pages.rooms.title}</h1>
        {canManage && (
          <div className="flex flex-wrap justify-end gap-2">
            {onImport && (
              <Button variant="tonal" icon="upload" onClick={onImport}>
                {importCopy.entry}
              </Button>
            )}
            {onNewFromPlan && (
              <Button variant="tonal" icon="auto_awesome" onClick={onNewFromPlan}>
                {planRoomCopy.button}
              </Button>
            )}
            <Button icon="add" onClick={onNew}>
              {roomsCopy.newRoom}
            </Button>
          </div>
        )}
      </div>

      {notice && (
        <p role="status" className="text-label font-semibold text-text-primary">
          {notice}
        </p>
      )}

      {actionError && (
        <p role="alert" className="text-label font-semibold text-danger">
          {actionError}
        </p>
      )}

      {status === "loading" && (
        <div aria-busy="true" className={GRID}>
          {[0, 1, 2].map((i) => (
            <Card key={i} className="h-32 animate-pulse">
              {null}
            </Card>
          ))}
        </div>
      )}

      {status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(errorCode ?? "internal")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="tonal" size="sm" onClick={onRetry}>
              {roomsCopy.retry}
            </Button>
            <ReportProblemButton errorCode={errorCode ?? "internal"} />
          </div>
        </Card>
      )}

      {status === "ready" && rooms.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <p className="text-label text-text-secondary">{shellCopy.pages.rooms.empty}</p>
        </Card>
      )}

      {status === "ready" && rooms.length > 0 && (
        <div className={GRID}>
          {rooms.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              actions={
                canManage && (
                  <>
                    <Button
                      variant="tonal"
                      size="sm"
                      icon="edit"
                      aria-label={roomsCopy.editLabel(room.code)}
                      onClick={() => onEdit(room)}
                    >
                      {roomsCopy.edit}
                    </Button>
                    <Button
                      variant="tonal"
                      size="sm"
                      icon="block"
                      aria-label={
                        room.disabled
                          ? roomsCopy.enableLabel(room.code)
                          : roomsCopy.disableLabel(room.code)
                      }
                      disabled={enablingId !== null}
                      onClick={() => (room.disabled ? onEnable(room) : onDisable(room))}
                    >
                      {room.disabled ? roomsCopy.enable : roomsCopy.disable}
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      aria-label={roomsCopy.deleteLabel(room.code)}
                      onClick={() => onDelete(room)}
                    >
                      {roomsCopy.delete}
                    </Button>
                  </>
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
