import "server-only";
import pg from "pg";
import type { RoomSignalKind } from "@/lib/realtime/signal";
import { createHub, type Hub } from "./hub";
import { createListener, type Listener, type ListenClient } from "./listener";

export type Realtime = { hub: Hub; listener: Listener };

declare global {
  var __simapRealtime: Realtime | undefined;
}

const logEntry = (entry: Record<string, unknown>) => console.error(JSON.stringify(entry));

/**
 * The per-process hub and the one LISTEN connection (D93), built lazily from `DATABASE_URL` (no new env); null when
 * it is unset. Nothing connects until the first stream asks the listener to come up.
 */
export function getRealtime(): Realtime | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!globalThis.__simapRealtime) {
    const hub = createHub({
      setTimer: setTimeout,
      clearTimer: (t) => clearTimeout(t as never),
      now: Date.now,
    });
    const listener = createListener({
      hub,
      connect: async () => {
        const client = new pg.Client({
          connectionString: url,
          application_name: "simap-realtime",
          keepAlive: true,
          connectionTimeoutMillis: 3000,
        });
        try {
          await client.connect();
        } catch (err) {
          client.end().catch(() => {});
          throw err;
        }
        return client as unknown as ListenClient;
      },
      setTimer: setTimeout,
      clearTimer: (t) => clearTimeout(t as never),
      random: Math.random,
      log: logEntry,
    });
    globalThis.__simapRealtime = { hub, listener };
  }
  return globalThis.__simapRealtime;
}

/** Signals a room's open streams on this process; a no-op when no hub exists (never creates one or a listener). */
export function signalRoomLocal(org: string, room: string, kind: RoomSignalKind): void {
  globalThis.__simapRealtime?.hub.deliverLocal(org, room, kind);
}
