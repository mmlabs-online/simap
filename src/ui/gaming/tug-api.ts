import type { ApiFetch } from "@/lib/api/fetch";
import type { TugRoom, TugSettingsView } from "@/lib/tug/settings";
import { createSwitchApi } from "./xidach-api";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const isRoom = (v: unknown): v is TugRoom =>
  isObj(v) &&
  typeof v.roomCode === "string" &&
  typeof v.roomName === "string" &&
  typeof v.roomDisabled === "boolean" &&
  typeof v.machines === "number";

/** The body as a view when every key has the right type, else undefined. */
function readView(body: unknown): TugSettingsView | undefined {
  if (!isObj(body)) return undefined;
  const { enabled, pointsOn, eventRunning, rooms } = body;
  if (
    typeof enabled !== "boolean" ||
    typeof pointsOn !== "boolean" ||
    typeof eventRunning !== "boolean" ||
    !Array.isArray(rooms) ||
    !rooms.every(isRoom)
  ) {
    return undefined;
  }
  return {
    enabled,
    pointsOn,
    eventRunning,
    rooms: rooms.map((r) => ({
      roomCode: r.roomCode,
      roomName: r.roomName,
      roomDisabled: r.roomDisabled,
      machines: r.machines,
    })),
  };
}

export const createTugApi = (fetcher: ApiFetch) =>
  createSwitchApi(fetcher, "/api/tug/settings", readView);

export type TugApi = ReturnType<typeof createTugApi>;
