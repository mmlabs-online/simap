import { ROOM_SIGNAL_KINDS, type RoomSignalKind } from "@/lib/realtime/signal";
import { isCanonicalUuid } from "./uuid";

export type RoomSignal = { org: string; room: string; kind: RoomSignalKind };

const MAX_LEN = 512;

/** Parses a NOTIFY payload; null for anything that is not exactly `{org, room, kind}`. */
export function parseRoomSignal(text: unknown): RoomSignal | null {
  if (typeof text !== "string" || text.length > MAX_LEN) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o);
  if (
    keys.length !== 3 ||
    !keys.includes("org") ||
    !keys.includes("room") ||
    !keys.includes("kind")
  ) {
    return null;
  }
  if (!isCanonicalUuid(o.org) || !isCanonicalUuid(o.room)) return null;
  if (!(ROOM_SIGNAL_KINDS as readonly unknown[]).includes(o.kind)) return null;
  return { org: o.org, room: o.room, kind: o.kind as RoomSignalKind };
}
